import type {
    NextApiRequest,
    NextApiResponse,
} from "next";

import { timingSafeEqual } from "crypto";
import { expireOrders } from "../../../lib/expireOrders";

// ==========================================
// ENDPOINT DE VENCIMIENTO DE RESERVAS
// MARTHA STORE
// ==========================================

// Comparar claves de forma segura.
function isValidAuthorization(
    authorization: string | undefined,
    secret: string
): boolean {

    if (!authorization) {
        return false;
    }

    const expected = Buffer.from(
        `Bearer ${secret}`,
        "utf8"
    );

    const received = Buffer.from(
        authorization,
        "utf8"
    );

    // timingSafeEqual requiere buffers
    // de la misma longitud.
    if (expected.length !== received.length) {
        return false;
    }

    return timingSafeEqual(expected, received);
}

// ==========================================
// FUNCIÓN PRINCIPAL DEL ENDPOINT
// ==========================================

export default async function handler(
    req: NextApiRequest,
    res: NextApiResponse
) {

    // Evitar almacenar respuestas en caché.
    res.setHeader(
        "Cache-Control",
        "no-store"
    );

    // ==========================================
    // 1. VALIDAR MÉTODO HTTP
    // ==========================================

    if (
        req.method !== "GET" &&
        req.method !== "POST"
    ) {

        res.setHeader("Allow", ["GET", "POST"]);

        return res.status(405).json({
            message: "Método no permitido",
        });
    }

    // ==========================================
    // 2. COMPROBAR CONFIGURACIÓN DEL SERVIDOR
    // ==========================================

    const cronSecret = process.env.CRON_SECRET;

    if (!cronSecret || cronSecret.length < 32) {

        console.error(
            "CRON_SECRET no está configurado correctamente"
        );

        return res.status(503).json({
            message: "Servicio no disponible",
        });
    }

    // ==========================================
    // 3. VALIDAR AUTORIZACIÓN
    // ==========================================

    const authorization = req.headers.authorization;

    if (
        !isValidAuthorization(
            authorization,
            cronSecret
        )
    ) {

        return res.status(401).json({
            message: "No autorizado",
        });
    }

    // ==========================================
    // 4. COMPROBAR SI EL SERVICIO ESTÁ ACTIVO
    // ==========================================

    const expirationEnabled =
        process.env.ORDER_EXPIRATION_ENABLED === "true";

    if (!expirationEnabled) {

        return res.status(200).json({
            success: true,
            enabled: false,
            executed: false,

            message:
                "El servicio de vencimiento está desactivado.",
        });
    }

    try {

        // ==========================================
        // 5. EJECUTAR SERVICIO DE VENCIMIENTO
        // ==========================================

        // Lote reducido para limitar el tiempo
        // de ejecución de cada solicitud.
        const result = await expireOrders(5);

        // ==========================================
        // 6. REGISTRAR RESULTADOS
        // ==========================================

        console.info(
            "[CRON] Vencimiento de reservas:",
            {
                found: result.found,
                cancelled: result.cancelled,
                skipped: result.skipped,
                failed: result.failed,
            }
        );

        // ==========================================
        // 7. RESPUESTA DEL SERVIDOR
        // ==========================================

        return res
            .status(result.failed > 0 ? 500 : 200)
            .json({

                success: result.failed === 0,
                enabled: true,
                executed: true,

                message:
                    result.failed > 0
                        ? "Proceso finalizado con errores."
                        : "Proceso de vencimiento finalizado.",

                result: {
                    startedAt: result.startedAt,
                    finishedAt: result.finishedAt,

                    found: result.found,
                    cancelled: result.cancelled,
                    skipped: result.skipped,
                    failed: result.failed,

                    cancelledOrderIds:
                        result.cancelledOrderIds,
                },
            });

    } catch (error: unknown) {

        console.error(
            "[CRON] Error ejecutando vencimiento:",
            error
        );

        return res.status(500).json({
            success: false,

            message:
                "No se pudo ejecutar el servicio de vencimiento.",
        });
    }
}