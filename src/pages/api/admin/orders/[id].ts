import type { NextApiRequest, NextApiResponse, } from "next";
import { Prisma } from "@prisma/client";
import { prisma } from "../../../../lib/prisma";
import { verifyToken } from "../../../../middleware/auth";
import { isAdmin } from "../../../../middleware/isAdmin";
import { cancelOrder } from "../../../../lib/cancelOrder";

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

    if (
        !Number.isInteger(orderId) ||
        orderId <= 0
    ) {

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
        // 5. IDENTIFICAR USUARIO DEL PEDIDO
        // ==========================================

        const orderOwner =
            await prisma.order.findUnique({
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

        const updatedOrder =
            await prisma.$transaction(

                async (tx) => {

                    // BLOQUEO 1: USUARIO

                    const lockedUsers =
                        await tx.$queryRaw<
                            Array<{ id: number }>
                        >`
                            SELECT id
                            FROM \`User\`
                            WHERE id = ${orderOwner.userId}
                            FOR UPDATE
                        `;

                    if (lockedUsers.length === 0) {
                        throw new Error(
                            "USER_NOT_FOUND"
                        );
                    }

                    // BLOQUEO 2: PEDIDO

                    const lockedOrders =
                        await tx.$queryRaw<
                            Array<{ id: number }>
                        >`
                            SELECT id
                            FROM \`Order\`
                            WHERE id = ${orderId}
                            FOR UPDATE
                        `;

                    if (lockedOrders.length === 0) {
                        throw new Error(
                            "ORDER_NOT_FOUND"
                        );
                    }

                    // ==========================================
                    // 7. CONSULTAR PEDIDO ACTUALIZADO
                    // ==========================================

                    const order =
                        await tx.order.findUnique({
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
                        throw new Error(
                            "ORDER_NOT_FOUND"
                        );
                    }

                    // ==========================================
                    // 8. VALIDAR TRANSICIONES
                    // ==========================================

                    if (order.status === "CANCELLED") {
                        throw new Error(
                            "ORDER_ALREADY_CANCELLED"
                        );
                    }

                    if (
                        order.status === "DELIVERED" &&
                        status !== "DELIVERED"
                    ) {
                        throw new Error(
                            "ORDER_ALREADY_DELIVERED"
                        );
                    }

                    // Si el estado no cambia,
                    // no realizamos otra actualización.

                    if (order.status === status) {
                        return order;
                    }

                    // ==========================================
                    // 9. CANCELACIÓN CENTRALIZADA
                    // ==========================================

                    if (status === "CANCELLED") {

                        return cancelOrder(
                            tx,
                            orderId,
                            "MANUAL"
                        );
                    }

                    // ==========================================
                    // 10. ACTUALIZACIÓN NORMAL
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
                    isolationLevel:
                        Prisma.TransactionIsolationLevel
                            .ReadCommitted,

                    maxWait: 5000,
                    timeout: 15000,
                }
            );

        // ==========================================
        // 11. RESPUESTA EXITOSA
        // ==========================================

        return res.status(200).json({
            message:
                "Estado del pedido actualizado correctamente",

            order: updatedOrder,
        });

    } catch (error: unknown) {

        console.error(
            "Error actualizando estado del pedido:",
            error
        );

        // ==========================================
        // 12. ERRORES CONTROLADOS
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
                message: "Usuario no encontrado",
            },

            ORDER_NOT_FOUND: {
                status: 404,
                message: "Pedido no encontrado",
            },

            ORDER_ALREADY_CANCELLED: {
                status: 409,
                message:
                    "Este pedido ya está cancelado.",
            },

            ORDER_ALREADY_DELIVERED: {
                status: 409,
                message:
                    "No se puede modificar un pedido entregado.",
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

            ORDER_PAYMENT_UNDER_REVIEW: {
                status: 409,
                message:
                    "Este pedido tiene un pago en revisión. Resuelve la revisión antes de cancelarlo.",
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

            ORDER_NOT_PENDING: {
                status: 409,
                message:
                    "El pedido no se encuentra pendiente.",
            },

            ORDER_NOT_EXPIRED: {
                status: 409,
                message:
                    "La reserva del pedido todavía no ha vencido.",
            },
        };

        const controlledError = errors[errorCode];

        if (controlledError) {

            return res
                .status(controlledError.status)
                .json({
                    message: controlledError.message,
                });
        }

        return res.status(500).json({
            message:
                "Error actualizando el pedido",
        });
    }
}