import type { NextApiRequest, NextApiResponse } from "next";
import { Prisma } from "@prisma/client";
import { prisma } from "../../../lib/prisma";
import { verifyToken } from "../../../middleware/auth";
import { calculateOrderExpiration } from "../../../lib/orderReservation";

// Validamos una clave UUID generada por el navegador.
const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Obtener un pedido existente para devolverlo
// sin volver a descontar inventario.
async function findExistingOrder(
    userId: number,
    checkoutKey: string
) {
    return prisma.order.findFirst({
        where: {
            userId,
            checkoutKey,
        },
        include: {
            orderItems: {
                include: {
                    product: true,
                    variant: true,
                },
            },
            payment: true,
        },
    });
}

export default async function handler(
    req: NextApiRequest,
    res: NextApiResponse
) {
    // 1. Método permitido.
    if (req.method !== "POST" && req.method !== "GET") {
        res.setHeader("Allow", ["POST", "GET"]);

        return res.status(405).json({
            message: "Método no permitido",
        });
    }

    // 2. Autenticación.
    const auth = verifyToken(req, res);

    if (auth !== true) return;

    const user = (req as any).user;
    const userId = Number(user?.userId);

    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(401).json({
            message: "No se pudo identificar al usuario",
        });
    }

    // 3. Clave del intento de compra.
    res.setHeader("Cache-Control", "private, no-store");
    const checkoutKey = req.method === "GET" ? req.query.checkoutKey : req.body?.checkoutKey;

    if (
        typeof checkoutKey !== "string" ||
        !UUID_REGEX.test(checkoutKey)
    ) {
        return res.status(400).json({
            message: "Identificador de compra inválido",
        });
    }

    try {
        // 4. Primero buscar si este intento ya creó
        // un pedido anteriormente.
        const existingOrder = await findExistingOrder(
            userId,
            checkoutKey
        );

        if (req.method === "GET") {

            if (!existingOrder) {

                return res.status(404).json({
                    message: "Intento no encontrado",
                });
            }

            // Hora actual del servidor para sincronizar
            // el contador de reservas del cliente.

            res.setHeader(
                "X-Server-Time",
                Date.now().toString()
            );

            return res.status(200).json(existingOrder);
        }

        if (existingOrder) {
            return res.status(200).json({
                message: "Pedido recuperado correctamente",
                alreadyCreated: true,
                ...existingOrder,
            });
        }

        // 5. Crear pedido dentro de una transacción.
        const result = await prisma.$transaction(
            async (tx) => {
                // Bloquear al usuario.
                // Dos checkouts del mismo cliente
                // no podrán procesarse simultáneamente.
                const lockedUsers = await tx.$queryRaw<
                    Array<{ id: number }>
                >`
                    SELECT id
                    FROM \`User\`
                    WHERE id = ${userId}
                    FOR UPDATE
                `;

                if (lockedUsers.length === 0) {
                    throw new Error("USER_NOT_FOUND");
                }

                // Volver a consultar la clave después
                // de obtener el bloqueo.
                const previousOrder = await tx.order.findFirst({
                    where: {
                        userId,
                        checkoutKey,
                    },
                    include: {
                        orderItems: {
                            include: {
                                product: true,
                                variant: true,
                            },
                        },
                        payment: true,
                    },
                });

                if (previousOrder) {
                    return {
                        order: previousOrder,
                        alreadyCreated: true,
                    };
                }

                // 6. Consultar el carrito.
                const cartItems = await tx.cartItem.findMany({
                    where: { userId },
                    include: {
                        product: true,
                        variant: true,
                    },
                    orderBy: {
                        id: "asc",
                    },
                });

                if (cartItems.length === 0) {
                    throw new Error("CART_EMPTY");
                }

                // 7. Consultar usuario.
                const currentUser = await tx.user.findUnique({
                    where: { id: userId },
                });

                if (!currentUser) {
                    throw new Error("USER_NOT_FOUND");
                }

                // 8. Validar y reservar inventario.
                for (const item of cartItems) {
                    if (!item.variant) {
                        throw new Error("VARIANT_REQUIRED");
                    }

                    if (item.variant.productId !== item.productId) {
                        throw new Error("INVALID_VARIANT");
                    }

                    if (
                        !Number.isInteger(item.quantity) ||
                        item.quantity <= 0
                    ) {
                        throw new Error("INVALID_QUANTITY");
                    }

                    if (item.variant.stock < item.quantity) {
                        throw new Error("INSUFFICIENT_STOCK");
                    }

                    const stockUpdate =
                        await tx.productVariant.updateMany({
                            where: {
                                id: item.variant.id,
                                productId: item.productId,
                                stock: {
                                    gte: item.quantity,
                                },
                            },
                            data: {
                                stock: {
                                    decrement: item.quantity,
                                },
                            },
                        });

                    if (stockUpdate.count !== 1) {
                        throw new Error("STOCK_CHANGED");
                    }
                }

                // 9. Calcular subtotal.
                const subtotal = cartItems.reduce(
                    (total, item) =>
                        total +
                        item.product.price * item.quantity,
                    0
                );

                // 10. Aplicar STYLE11.
                let discountAmount = 0;
                let promoCode: string | null = null;

                if (
                    currentUser.welcomeCode === "STYLE11" &&
                    currentUser.welcomeDiscountUsed === false
                ) {
                    discountAmount = Math.round(
                        subtotal * 0.11
                    );

                    promoCode = "STYLE11";
                }

                const totalAmount =
                    subtotal - discountAmount;

                // ==========================================
                // RESERVA DE INVENTARIO DURANTE 40 MINUTOS
                // ==========================================

                // Fecha de creación controlada por el servidor.
                const createdAt = new Date();

                // Calcular la fecha límite de la reserva.
                const expiresAt = calculateOrderExpiration(createdAt);

                // 11. Crear el pedido.
                const newOrder = await tx.order.create({
                    data: {
                        userId,
                        checkoutKey,
                        // Sistema de reserva de inventario.
                        createdAt,
                        expiresAt,
                        paymentUnderReview: false,
                        expiredAt: null,

                        subtotal,
                        discountAmount,
                        promoCode,
                        totalAmount,

                        welcomeDiscountConsumed:
                            promoCode === "STYLE11",

                        welcomeDiscountRestored: false,

                        orderItems: {
                            create: cartItems.map((item) => ({
                                productId: item.productId,
                                variantId: item.variantId!,
                                quantity: item.quantity,
                                unitPrice: item.product.price,
                                size: item.variant!.size,
                                color: item.variant!.color,
                            })),
                        },
                    },
                    include: {
                        orderItems: {
                            include: {
                                product: true,
                                variant: true,
                            },
                        },
                    },
                });

                // 12. Crear el registro de pago.
                const payment = await tx.payment.create({
                    data: {
                        orderId: newOrder.id,
                        provider: "WHATSAPP",
                        amount: newOrder.totalAmount,
                        status: "PENDING",
                        reference: `ORD-${newOrder.id}`,
                    },
                });

                // 13. Marcar el beneficio como usado.
                if (promoCode === "STYLE11") {
                    await tx.user.update({
                        where: { id: userId },
                        data: {
                            welcomeDiscountUsed: true,
                        },
                    });
                }

                // 14. Vaciar carrito.
                await tx.cartItem.deleteMany({
                    where: { userId },
                });

                return {
                    order: {
                        ...newOrder,
                        payment: [payment],
                    },
                    alreadyCreated: false,
                };
            },
            {
                isolationLevel:
                    Prisma.TransactionIsolationLevel.ReadCommitted,
                maxWait: 5000,
                timeout: 15000,
            }
        );

        return res
            .status(result.alreadyCreated ? 200 : 201)
            .json({
                message: result.alreadyCreated
                    ? "Pedido recuperado correctamente"
                    : "Pedido creado correctamente",
                alreadyCreated: result.alreadyCreated,
                ...result.order,
            });

    } catch (error: unknown) {
        console.error("Error al crear pedido:", error);

        // Si la restricción única detecta que
        // el pedido ya existe, recuperarlo.
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002"
        ) {
            const recoveredOrder = await findExistingOrder(
                userId,
                checkoutKey
            );

            if (recoveredOrder) {
                return res.status(200).json({
                    message: "Pedido recuperado correctamente",
                    alreadyCreated: true,
                    ...recoveredOrder,
                });
            }
        }

        const code =
            error instanceof Error ? error.message : "";

        switch (code) {
            case "CART_EMPTY":
                return res.status(400).json({
                    message: "Tu carrito está vacío",
                });

            case "USER_NOT_FOUND":
                return res.status(404).json({
                    message: "Usuario no encontrado",
                });

            case "VARIANT_REQUIRED":
                return res.status(400).json({
                    message:
                        "Uno de tus productos no tiene talla y color seleccionados.",
                });

            case "INVALID_VARIANT":
                return res.status(400).json({
                    message:
                        "Una de las variantes seleccionadas no es válida.",
                });

            case "INVALID_QUANTITY":
                return res.status(400).json({
                    message:
                        "Una de las cantidades del carrito no es válida.",
                });

            case "INSUFFICIENT_STOCK":
            case "STOCK_CHANGED":
                return res.status(409).json({
                    message:
                        "Las existencias cambiaron. Revisa tu carrito.",
                });

            default:
                return res.status(500).json({
                    message:
                        "No se pudo completar tu pedido. Inténtalo nuevamente.",
                });
        }
    }
}