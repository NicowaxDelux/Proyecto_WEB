import type { NextApiRequest, NextApiResponse } from "next";
import { Prisma } from "@prisma/client";
import { prisma } from "../../../../lib/prisma";
import { verifyToken } from "../../../../middleware/auth";
import { isAdmin } from "../../../../middleware/isAdmin";

// ==========================================
// ESTADOS PERMITIDOS
// ==========================================

const allowedStatuses = [
    "PENDING",
    "PREPARING",
    "SHIPPED",
    "DELIVERED",
    "CANCELLED",
];

export default async function handler(
    req: NextApiRequest,
    res: NextApiResponse
) {

    // ==========================================
    // 1. VALIDAR MÉTODO HTTP
    // ==========================================

    if (req.method !== "PUT") {

        res.setHeader("Allow", ["PUT"]);

        return res.status(405).json({
            message: "Método no permitido",
        });
    }

    // ==========================================
    // 2. VERIFICAR AUTENTICACIÓN
    // ==========================================

    const auth = verifyToken(req, res);

    if (auth !== true) return;

    // ==========================================
    // 3. VERIFICAR ADMINISTRADOR
    // ==========================================

    const admin = isAdmin(req, res);

    if (admin !== true) return;

    // ==========================================
    // 4. VALIDAR ID Y ESTADO
    // ==========================================

    const orderId = Number(req.query.id);

    if (!Number.isInteger(orderId) || orderId <= 0) {

        return res.status(400).json({
            message: "ID de pedido inválido",
        });
    }

    const { status } = req.body ?? {};

    if (
        typeof status !== "string" ||
        !allowedStatuses.includes(status)
    ) {

        return res.status(400).json({
            message: "Estado de pedido inválido",
        });
    }

    try {

        // ==========================================
        // 5. IDENTIFICAR EL USUARIO DEL PEDIDO
        // ==========================================

        const orderOwner = await prisma.order.findUnique({
            where: {
                id: orderId,
            },
            select: {
                userId: true,
            },
        });

        if (!orderOwner) {
            return res.status(404).json({
                message: "Pedido no encontrado",
            });
        }

        // ==========================================
        // 6. TRANSACCIÓN SEGURA
        // ==========================================

        const updatedOrder = await prisma.$transaction(
            async (tx) => {

                // Primero bloqueamos al usuario.
                // Este es el mismo orden utilizado
                // por el checkout.

                const lockedUsers = await tx.$queryRaw<
                    Array<{ id: number }>
                >`
                    SELECT id
                    FROM \`User\`
                    WHERE id = ${orderOwner.userId}
                    FOR UPDATE
                `;

                if (lockedUsers.length === 0) {
                    throw new Error("USER_NOT_FOUND");
                }

                // Después bloqueamos el pedido.
                // Así evitamos cancelaciones simultáneas.

                const lockedOrders = await tx.$queryRaw<
                    Array<{ id: number }>
                >`
                    SELECT id
                    FROM \`Order\`
                    WHERE id = ${orderId}
                    FOR UPDATE
                `;

                if (lockedOrders.length === 0) {
                    throw new Error("ORDER_NOT_FOUND");
                }

                // Consultar la información actualizada.
                const order = await tx.order.findUnique({
                    where: {
                        id: orderId,
                    },

                    include: {
                        orderItems: true,

                        payment: {
                            select: {
                                status: true,
                            },
                        },
                    },
                });

                if (!order) {
                    throw new Error("ORDER_NOT_FOUND");
                }

                // ==========================================
                // 7. VALIDAR TRANSICIONES
                // ==========================================

                if (order.status === "CANCELLED") {
                    throw new Error("ORDER_ALREADY_CANCELLED");
                }

                if (
                    order.status === "DELIVERED" &&
                    status !== "DELIVERED"
                ) {
                    throw new Error("ORDER_ALREADY_DELIVERED");
                }

                // Si el estado no cambia, no hacemos nada.
                if (order.status === status) {
                    return order;
                }

                // ==========================================
                // 8. CANCELAR PEDIDO
                // ==========================================

                if (status === "CANCELLED") {

                    // No cancelar pedidos con pagos confirmados.
                    const hasPaidPayment = order.payment.some(
                        (payment) => payment.status === "PAID"
                    );

                    if (hasPaidPayment) {
                        throw new Error("ORDER_HAS_CONFIRMED_PAYMENT");
                    }

                    // No cancelar pedidos enviados o entregados.
                    if (
                        order.status === "SHIPPED" ||
                        order.status === "DELIVERED"
                    ) {
                        throw new Error("ORDER_CANNOT_BE_CANCELLED");
                    }

                    // ==========================================
                    // 9. RESTAURAR INVENTARIO
                    // ==========================================

                    for (const item of order.orderItems) {

                        if (!item.variantId) {
                            throw new Error("ORDER_VARIANT_MISSING");
                        }

                        if (
                            !Number.isInteger(item.quantity) ||
                            item.quantity <= 0
                        ) {
                            throw new Error("INVALID_ORDER_QUANTITY");
                        }

                        const restored = await tx.productVariant.updateMany({
                            where: {
                                id: item.variantId,
                                productId: item.productId,
                            },

                            data: {
                                stock: {
                                    increment: item.quantity,
                                },
                            },
                        });

                        if (restored.count !== 1) {
                            throw new Error("ORDER_VARIANT_MISSING");
                        }
                    }

                    // ==========================================
                    // 10. COMPROBAR DESCUENTO STYLE11
                    // ==========================================

                    let restoreWelcomeDiscount = false;

                    if (
                        order.welcomeDiscountConsumed === true &&
                        order.welcomeDiscountRestored === false &&
                        order.promoCode === "STYLE11"
                    ) {

                        // Buscar otros pedidos activos
                        // que hayan consumido el beneficio.
                        const otherWelcomeOrders = await tx.order.count({
                            where: {
                                userId: order.userId,

                                id: {
                                    not: order.id,
                                },

                                welcomeDiscountConsumed: true,

                                status: {
                                    not: "CANCELLED",
                                },
                            },
                        });

                        restoreWelcomeDiscount =
                            otherWelcomeOrders === 0;
                    }

                    // ==========================================
                    // 11. ACTUALIZAR PEDIDO
                    // ==========================================

                    const cancelledOrder = await tx.order.update({
                        where: {
                            id: orderId,
                        },

                        data: {
                            status: "CANCELLED",

                            welcomeDiscountRestored:
                                restoreWelcomeDiscount
                                    ? true
                                    : order.welcomeDiscountRestored,
                        },
                    });

                    // ==========================================
                    // 12. RESTAURAR BENEFICIO AL USUARIO
                    // ==========================================

                    if (restoreWelcomeDiscount) {

                        await tx.user.update({
                            where: {
                                id: order.userId,
                            },

                            data: {
                                welcomeDiscountUsed: false,
                            },
                        });
                    }

                    return cancelledOrder;
                }

                // ==========================================
                // 13. ACTUALIZACIÓN NORMAL
                // ==========================================

                return tx.order.update({
                    where: {
                        id: orderId,
                    },

                    data: {
                        status,
                    },
                });

            },
            {
                isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
                maxWait: 5000,
                timeout: 15000,
            }
        );

        // ==========================================
        // 14. RESPUESTA EXITOSA
        // ==========================================

        return res.status(200).json({
            message: "Estado del pedido actualizado correctamente",
            order: updatedOrder,
        });

    } catch (error: unknown) {

        console.error(
            "Error actualizando estado del pedido:",
            error
        );

        // ==========================================
        // 15. ERRORES CONTROLADOS
        // ==========================================

        const errorCode =
            error instanceof Error ? error.message : "";

        const errors: Record<
            string,
            { status: number; message: string }
        > = {

            USER_NOT_FOUND: {
                status: 404,
                message: "Usuario no encontrado",
            },

            ORDER_NOT_FOUND: {
                status: 404,
                message: "Pedido no encontrado",
            },

            ORDER_ALREADY_CANCELLED: {
                status: 409,
                message: "Este pedido ya está cancelado.",
            },

            ORDER_ALREADY_DELIVERED: {
                status: 409,
                message: "No se puede modificar un pedido entregado.",
            },

            ORDER_HAS_CONFIRMED_PAYMENT: {
                status: 409,
                message:
                    "No se puede cancelar un pedido con un pago confirmado.",
            },

            ORDER_CANNOT_BE_CANCELLED: {
                status: 409,
                message:
                    "No se puede cancelar un pedido enviado o entregado.",
            },

            ORDER_VARIANT_MISSING: {
                status: 409,
                message:
                    "No se puede restaurar el inventario porque falta una variante del pedido.",
            },

            INVALID_ORDER_QUANTITY: {
                status: 409,
                message:
                    "El pedido contiene una cantidad inválida.",
            },
        };

        const controlledError = errors[errorCode];

        if (controlledError) {
            return res.status(controlledError.status).json({
                message: controlledError.message,
            });
        }

        return res.status(500).json({
            message: "Error actualizando el pedido",
        });
    }
}