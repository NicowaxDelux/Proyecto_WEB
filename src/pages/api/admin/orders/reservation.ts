import type { NextApiRequest, NextApiResponse,} from "next";
import { Prisma } from "@prisma/client";
import { prisma } from "../../../../lib/prisma";
import { verifyToken } from "../../../../middleware/auth";
import { isAdmin } from "../../../../middleware/isAdmin";

// ==========================================
// GESTIÓN ADMINISTRATIVA DE RESERVAS
// MARTHA STORE
// ==========================================

const allowedActions = [
    "START_REVIEW",
    "END_REVIEW",
    "EXTEND_RESERVATION",
];

// ==========================================
// CONFIGURACIÓN DE EXTENSIONES
// ==========================================

// Minutos adicionales permitidos.
const allowedExtensionMinutes = [15, 30, 60];

// Máximo tiempo futuro permitido.
const MAX_RESERVATION_MINUTES = 120;

// Conversión de minutos a milisegundos.
const MINUTE_MS = 60 * 1000;

// ==========================================
// FUNCIÓN PRINCIPAL
// ==========================================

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
    // 4. VALIDAR DATOS RECIBIDOS
    // ==========================================

    const {
        orderId,
        action,
        extensionMinutes,
    } = req.body ?? {};

    if (
        typeof orderId !== "number" ||
        !Number.isInteger(orderId) ||
        orderId <= 0
    ) {

        return res.status(400).json({
            message: "ID de pedido inválido",
        });
    }

    if (
        typeof action !== "string" ||
        !allowedActions.includes(action)
    ) {

        return res.status(400).json({
            message: "Acción de reserva inválida",
        });
    }

    // ==========================================
    // 4.1 VALIDAR MINUTOS DE EXTENSIÓN
    // ==========================================

    // Solo se validan cuando la acción
    // corresponde a una extensión de reserva.

    if (action === "EXTEND_RESERVATION") {

        if (
            typeof extensionMinutes !== "number" ||
            !Number.isInteger(extensionMinutes) ||
            !allowedExtensionMinutes.includes(
                extensionMinutes
            )
        ) {

            return res.status(400).json({
                message:
                    "La extensión debe ser de 15, 30 o 60 minutos.",
            });
        }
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

                    // ==================================
                    // BLOQUEO 1: USUARIO
                    // ==================================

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

                    // ==================================
                    // BLOQUEO 2: PEDIDO
                    // ==================================

                    const lockedOrders =
                        await tx.$queryRaw<
                            Array<{ id: number }>
                        >`
                            SELECT id
                            FROM \`Order\`
                            WHERE id = ${orderId}
                            AND userId = ${orderOwner.userId}
                            FOR UPDATE
                        `;

                    if (lockedOrders.length === 0) {

                        throw new Error(
                            "ORDER_NOT_FOUND"
                        );
                    }

                    // ==================================
                    // 7. CONSULTAR PEDIDO ACTUALIZADO
                    // ==================================

                    const order =
                        await tx.order.findUnique({

                            where: {
                                id: orderId,
                            },

                            include: {
                                payment: {
                                    select: {
                                        id: true,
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

                    // ==================================
                    // 8. PROTEGER PEDIDOS CANCELADOS
                    // ==================================

                    if (
                        order.status === "CANCELLED"
                    ) {

                        throw new Error(
                            "ORDER_CANCELLED"
                        );
                    }

                    // ==================================
                    // 9. VERIFICAR PAGOS
                    // ==================================

                    const hasConfirmedPayment =
                        order.payment.some(
                            (payment) =>
                                payment.status === "PAID"
                        );

                    const hasPendingPayment =
                        order.payment.some(
                            (payment) =>
                                payment.status === "PENDING"
                        );

                    // ==================================
                    // 10. INICIAR REVISIÓN
                    // ==================================

                    if (action === "START_REVIEW") {

                        // Solo pedidos pendientes.

                        if (
                            order.status !== "PENDING"
                        ) {

                            throw new Error(
                                "ORDER_NOT_PENDING"
                            );
                        }

                        // No revisar pedidos ya pagados.

                        if (hasConfirmedPayment) {

                            throw new Error(
                                "ORDER_ALREADY_PAID"
                            );
                        }

                        // Debe existir un pago pendiente.

                        if (!hasPendingPayment) {

                            throw new Error(
                                "NO_PENDING_PAYMENT"
                            );
                        }

                        // Proteger únicamente pedidos
                        // que tengan una reserva.

                        if (!order.expiresAt) {

                            throw new Error(
                                "ORDER_HAS_NO_RESERVATION"
                            );
                        }

                        // Evitar modificaciones repetidas.

                        if (order.paymentUnderReview) {

                            return order;
                        }

                        // Activar protección de reserva.

                        return tx.order.update({

                            where: {
                                id: orderId,
                            },

                            data: {
                                paymentUnderReview: true,
                            },
                        });
                    }

                    // ==================================
                    // 11. FINALIZAR REVISIÓN
                    // ==================================

                    if (action === "END_REVIEW") {

                        // Si no está en revisión,
                        // no necesitamos modificarlo.

                        if (!order.paymentUnderReview) {

                            return order;
                        }

                        // Desactivar la protección.

                        return tx.order.update({

                            where: {
                                id: orderId,
                            },

                            data: {
                                paymentUnderReview: false,
                            },
                        });
                    }

                    // ==================================
                    // 12. EXTENDER RESERVA
                    // ==================================

                    if (
                        action === "EXTEND_RESERVATION"
                    ) {

                        // Solo extender pedidos pendientes.

                        if (
                            order.status !== "PENDING"
                        ) {

                            throw new Error(
                                "ORDER_NOT_PENDING"
                            );
                        }

                        // No extender pedidos pagados.

                        if (hasConfirmedPayment) {

                            throw new Error(
                                "ORDER_ALREADY_PAID"
                            );
                        }

                        // Debe existir un pago pendiente.

                        if (!hasPendingPayment) {

                            throw new Error(
                                "NO_PENDING_PAYMENT"
                            );
                        }

                        // El pedido debe tener una reserva.

                        if (!order.expiresAt) {

                            throw new Error(
                                "ORDER_HAS_NO_RESERVATION"
                            );
                        }

                        // Protección adicional contra
                        // pedidos previamente vencidos
                        // y procesados.

                        if (order.expiredAt !== null) {

                            throw new Error(
                                "ORDER_ALREADY_EXPIRED"
                            );
                        }

                        // ==================================
                        // 12.1 CALCULAR NUEVO VENCIMIENTO
                        // ==================================

                        const now = new Date();

                        // Si la reserva está vigente,
                        // conservamos el tiempo restante.
                        //
                        // Si ya venció, pero todavía no
                        // fue cancelada, usamos la hora
                        // actual como punto de partida.

                        const baseTime = Math.max(
                            order.expiresAt.getTime(),
                            now.getTime()
                        );

                        // Calcular la nueva fecha.

                        const newExpiresAt = new Date(
                            baseTime +
                            extensionMinutes * MINUTE_MS
                        );

                        // ==================================
                        // 12.2 VALIDAR LÍMITE DE RESERVA
                        // ==================================

                        const maxExpiresAt =
                            now.getTime() +
                            MAX_RESERVATION_MINUTES *
                            MINUTE_MS;

                        if (
                            newExpiresAt.getTime() >
                            maxExpiresAt
                        ) {

                            throw new Error(
                                "RESERVATION_LIMIT_EXCEEDED"
                            );
                        }

                        // ==================================
                        // 12.3 ACTUALIZAR RESERVA
                        // ==================================

                        // Únicamente modificamos expiresAt.
                        //
                        // NO modificamos:
                        // - Inventario.
                        // - Estado del pedido.
                        // - Estado del pago.
                        // - Descuentos.
                        // - Total del pedido.
                        // - Protección de revisión.

                        return tx.order.update({

                            where: {
                                id: orderId,
                            },

                            data: {
                                expiresAt: newExpiresAt,
                            },
                        });
                    }

                    throw new Error("INVALID_ACTION");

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
        // 13. MENSAJE SEGÚN LA ACCIÓN
        // ==========================================

        let message = "";

        switch (action) {

            case "START_REVIEW":

                message =
                    "Pago en revisión. Reserva protegida.";

                break;

            case "END_REVIEW":

                message =
                    "Revisión del pago finalizada.";

                break;

            case "EXTEND_RESERVATION":

                message =
                    `Reserva extendida correctamente por ${extensionMinutes} minutos.`;

                break;
        }

        // ==========================================
        // 14. RESPUESTA EXITOSA
        // ==========================================

        return res.status(200).json({

            message,

            order: {
                id: updatedOrder.id,
                status: updatedOrder.status,
                expiresAt: updatedOrder.expiresAt,

                paymentUnderReview:
                    updatedOrder.paymentUnderReview,
            },
        });

    } catch (error: unknown) {

        console.error(
            "Error gestionando la reserva:",
            error
        );

        // ==========================================
        // 15. ERRORES CONTROLADOS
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

            ORDER_CANCELLED: {
                status: 409,
                message:
                    "No se puede gestionar la reserva de un pedido cancelado.",
            },

            ORDER_NOT_PENDING: {
                status: 409,
                message:
                    action === "EXTEND_RESERVATION"
                        ? "Solo se pueden extender reservas de pedidos pendientes."
                        : "Solo se pueden iniciar revisiones en pedidos pendientes.",
            },

            ORDER_ALREADY_PAID: {
                status: 409,
                message:
                    "Este pedido ya tiene un pago confirmado.",
            },

            NO_PENDING_PAYMENT: {
                status: 409,
                message:
                    action === "EXTEND_RESERVATION"
                        ? "El pedido no tiene un pago pendiente para extender su reserva."
                        : "El pedido no tiene un pago pendiente para revisar.",
            },

            ORDER_HAS_NO_RESERVATION: {
                status: 409,
                message:
                    "Este pedido no tiene una reserva de inventario.",
            },

            ORDER_ALREADY_EXPIRED: {
                status: 409,
                message:
                    "No se puede extender una reserva cuyo vencimiento ya fue procesado.",
            },

            RESERVATION_LIMIT_EXCEEDED: {
                status: 409,
                message:
                    `La reserva no puede superar los ${MAX_RESERVATION_MINUTES} minutos desde el momento actual.`,
            },

            INVALID_ACTION: {
                status: 400,
                message: "Acción inválida.",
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
                "No se pudo gestionar la reserva.",
        });
    }
}