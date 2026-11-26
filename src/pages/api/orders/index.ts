import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "../../../lib/prisma";
import { verifyToken } from "../../../middleware/auth";

export default async function handler(
    req: NextApiRequest,
    res: NextApiResponse
) {

    // ==========================================
    // 1. PROTECCIÓN CONTRA CACHÉ
    // ==========================================

    // Los pedidos contienen información privada.
    // Siempre debemos consultar información actualizada.

    res.setHeader("Cache-Control", "private, no-store");

    // ==========================================
    // 2. VALIDAR MÉTODO HTTP
    // ==========================================

    // Este endpoint solamente acepta solicitudes GET.

    if (req.method !== "GET") {

        res.setHeader("Allow", ["GET"]);

        return res.status(405).json({
            message: "Método no permitido",
        });
    }

    // ==========================================
    // 3. AUTENTICACIÓN DEL CLIENTE
    // ==========================================

    const auth = verifyToken(req, res);

    if (auth !== true) return;

    const user = (req as any).user;

    const userId = Number(user?.userId);

    // Validar estrictamente el identificador.

    if (!Number.isInteger(userId) || userId <= 0) {

        return res.status(401).json({
            message: "No se pudo identificar al usuario",
        });
    }

    try {

        // ==========================================
        // 4. CONSULTAR PEDIDOS DEL CLIENTE
        // ==========================================

        const orders = await prisma.order.findMany({

            // Consultar exclusivamente los pedidos
            // del usuario autenticado.

            where: {
                userId,
            },

            // Mostrar primero los pedidos más recientes.

            orderBy: {
                createdAt: "desc",
            },

            include: {

                // Información de los productos comprados.

                orderItems: {

                    include: {

                        product: {

                            select: {
                                id: true,
                                name: true,
                                imageUrl: true,
                            },
                        },
                    },
                },

                // Información de los pagos asociados.

                payment: {

                    select: {
                        id: true,
                        provider: true,
                        status: true,
                        amount: true,
                        reference: true,
                        createdAt: true,
                    },

                    orderBy: {
                        createdAt: "desc",
                    },
                },
            },
        });

        // ==========================================
        // 5. HORA ACTUAL DEL SERVIDOR
        // ==========================================

        // Enviar la hora del servidor en milisegundos.
        // Nos ayudará a sincronizar los contadores
        // independientemente del reloj del cliente.

        res.setHeader(
            "X-Server-Time",
            Date.now().toString()
        );

        // ==========================================
        // 6. DEVOLVER PEDIDOS
        // ==========================================

        // Conservamos el formato original para no
        // afectar nuestra página Mis pedidos.

        return res.status(200).json(orders);

    } catch (error) {

        console.error(
            "Error al consultar los pedidos:",
            error
        );

        return res.status(500).json({
            message: "No se pudieron consultar tus pedidos",
        });
    }
}