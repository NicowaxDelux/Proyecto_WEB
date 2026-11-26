import type { NextApiRequest, NextApiResponse } from "next";
import { Prisma } from "@prisma/client";
import { prisma } from "../../../../lib/prisma";
import { verifyToken } from "../../../../middleware/auth";
import { isAdmin } from "../../../../middleware/isAdmin";

// ==========================================
// ESTADOS PERMITIDOS PARA PAGOS
// ==========================================

const allowedStatuses = [
    "PENDING",
    "PAID",
    "CANCELLED",
];

export default async function handler(
    req: NextApiRequest,
    res: NextApiResponse
) {

    res.setHeader("Cache-Control", "no-store");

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
    // 4. VALIDAR ID DEL PAGO
    // ==========================================

    const paymentId = Number(req.query.id);

    if (
        typeof req.query.id !== "string" ||
        !Number.isSafeInteger(paymentId) ||
        paymentId <= 0
    ) {

        return res.status(400).json({
            message: "ID de pago inválido",
        });
    }

    // ==========================================
    // 5. VALIDAR ESTADO SOLICITADO
    // ==========================================

    const { status } = req.body ?? {};

    if (
        typeof status !== "string" ||
        !allowedStatuses.includes(status)
    ) {

        return res.status(400).json({
            message: "Estado de pago inválido",
        });
    }

    try {

        // ==========================================
        // 6. IDENTIFICAR PEDIDO Y USUARIO
        // ==========================================

        // Consulta preliminar.
        // Los datos serán consultados nuevamente
        // dentro de la transacción bajo bloqueo.

        const paymentOwner = await prisma.payment.findUnique({

            where: {
                id: paymentId,
            },

            select: {
                orderId: true,

                order: {
                    select: {
                        userId: true,
                    },
                },
            },
        });

        if (!paymentOwner) {

            return res.status(404).json({
                message: "Pago no encontrado",
            });
        }

        // ==========================================
        // 7. TRANSACCIÓN SEGURA
        // ==========================================

        const updatedPayment = await prisma.$transaction(

            async (tx) => {

                // ==================================
                // BLOQUEO 1: USUARIO
                // ==================================

                // Mismo orden que checkout,
                // cancelación y gestión de reservas.

                const lockedUsers = await tx.$queryRaw<
                    Array<{ id: number }>
                >`
                    SELECT id
                    FROM \`User\`
                    WHERE id = ${paymentOwner.order.userId}
                    FOR UPDATE
                `;

                if (lockedUsers.length === 0) {

                    throw new Error("USER_NOT_FOUND");
                }

                // ==================================
                // BLOQUEO 2: PEDIDO
                // ==================================

                const lockedOrders = await tx.$queryRaw<
                    Array<{ id: number }>
                >`
                    SELECT id
                    FROM \`Order\`
                    WHERE id = ${paymentOwner.orderId}
                    AND userId = ${paymentOwner.order.userId}
                    FOR UPDATE
                `;

                if (lockedOrders.length === 0) {

                    throw new Error("ORDER_NOT_FOUND");
                }

                // ==========================================
                // 8. CONSULTAR DATOS ACTUALIZADOS
                // ==========================================

                const payment = await tx.payment.findUnique({

                    where: {
                        id: paymentId,
                    },

                    include: {
                        order: {
                            include: {
                                payment: {
                                    select: {
                                        id: true,
                                        status: true,
                                    },
                                },
                            },
                        },
                    },
                });

                if (!payment) {

                    throw new Error("PAYMENT_NOT_FOUND");
                }

                // Verificar que el pago continúa asociado
                // al pedido y usuario que hemos bloqueado.

                if (
                    payment.orderId !== paymentOwner.orderId ||
                    payment.order.userId !== paymentOwner.order.userId
                ) {

                    throw new Error("PAYMENT_ASSOCIATION_CHANGED");
                }

                // ==========================================
                // 9. VALIDAR ESTADO DEL PEDIDO
                // ==========================================

                if (payment.order.status === "CANCELLED") {

                    throw new Error("ORDER_CANCELLED");
                }

                // ==========================================
                // 10. IDEMPOTENCIA DEL PAGO
                // ==========================================

                // Si el pago ya tiene el estado solicitado,
                // no volvemos a modificar su estado.

                if (payment.status === status) {

                    // NUEVO:
                    // Corregir revisiones que hayan quedado
                    // activas en pagos ya confirmados.

                    if (
                        status === "PAID" &&
                        payment.order.paymentUnderReview
                    ) {

                        await tx.order.update({

                            where: {
                                id: payment.orderId,
                            },

                            data: {
                                paymentUnderReview: false,
                            },
                        });
                    }

                    // Devolver el registro actualizado.

                    return tx.payment.findUniqueOrThrow({

                        where: {
                            id: paymentId,
                        },
                    });
                }

                // ==========================================
                // 11. PROTEGER PAGOS FINALIZADOS
                // ==========================================

                if (
                    payment.status === "PAID" ||
                    payment.status === "CANCELLED"
                ) {

                    throw new Error(
                        "PAYMENT_ALREADY_FINALIZED"
                    );
                }

                // ==========================================
                // 12. EVITAR PAGOS CONFIRMADOS DUPLICADOS
                // ==========================================

                if (status === "PAID") {

                    const anotherConfirmedPayment =
                        payment.order.payment.some(

                            (otherPayment) =>
                                otherPayment.id !== payment.id &&
                                otherPayment.status === "PAID"
                        );

                    if (anotherConfirmedPayment) {

                        throw new Error("ORDER_ALREADY_PAID");
                    }
                }

                // ==========================================
                // 13. ACTUALIZAR ESTADO DEL PAGO
                // ==========================================

                const updated = await tx.payment.update({

                    where: {
                        id: paymentId,
                    },

                    data: {
                        status,
                    },
                });

                // ==========================================
                // 14. FINALIZAR REVISIÓN AUTOMÁTICAMENTE
                // ==========================================

                // NUEVO:
                // Cuando el administrador confirma el pago,
                // ya no necesitamos mantener la protección
                // temporal de revisión.
                //
                // El pago confirmado protege directamente
                // al pedido contra el vencimiento.

                if (
                    status === "PAID" &&
                    payment.order.paymentUnderReview
                ) {

                    await tx.order.update({

                        where: {
                            id: payment.orderId,
                        },

                        data: {
                            paymentUnderReview: false,
                        },
                    });
                }

                // IMPORTANTE:
                // No modificamos Order.status.
                // No modificamos expiresAt.
                // No modificamos el inventario.
                // No modificamos el descuento STYLE11.
                //
                // Ambas actualizaciones pertenecen
                // a la misma transacción.

                return updated;

            },

            {
                isolationLevel:
                    Prisma.TransactionIsolationLevel.ReadCommitted,

                maxWait: 5000,
                timeout: 15000,
            }
        );

        // ==========================================
        // 15. RESPUESTA EXITOSA
        // ==========================================

        return res.status(200).json({

            message:
                status === "PAID"
                    ? "Pago confirmado correctamente. Revisión finalizada."
                    : "Estado del pago actualizado correctamente",

            payment: updatedPayment,
        });

    } catch (error: unknown) {

        console.error(
            "Error actualizando el pago:",
            error
        );

        // ==========================================
        // 16. ERRORES CONTROLADOS
        // ==========================================

        const errorCode =
            error instanceof Error
                ? error.message
                : "";

        const errors: Record<
            string,
            {
                status: number;
                message: string;
            }
        > = {

            USER_NOT_FOUND: {
                status: 404,
                message: "Usuario no encontrado.",
            },

            ORDER_NOT_FOUND: {
                status: 404,
                message: "Pedido no encontrado.",
            },

            PAYMENT_NOT_FOUND: {
                status: 404,
                message: "Pago no encontrado.",
            },

            ORDER_CANCELLED: {
                status: 409,
                message:
                    "No se puede actualizar un pago de un pedido cancelado.",
            },

            PAYMENT_ALREADY_FINALIZED: {
                status: 409,
                message:
                    "Este pago ya fue finalizado y no puede modificarse.",
            },

            ORDER_ALREADY_PAID: {
                status: 409,
                message:
                    "Este pedido ya tiene otro pago confirmado.",
            },

            PAYMENT_ASSOCIATION_CHANGED: {
                status: 409,
                message:
                    "La información del pago cambió. Actualiza la página e inténtalo nuevamente.",
            },
        };

        const controlledError = errors[errorCode];

        if (controlledError) {

            return res.status(controlledError.status).json({

                message: controlledError.message,
            });
        }

        return res.status(500).json({

            message: "No se pudo actualizar el pago.",
        });
    }
}