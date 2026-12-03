import { useEffect, useState } from "react";
import Head from "next/head";

// ==========================================
// TIPADO DE LA IDENTIDAD DE LA TIENDA
// ==========================================

type StoreSettings = {
    storeName: string;
    faviconUrl: string | null;
};

// ==========================================
// CONFIGURACIÓN PREDETERMINADA
// ==========================================

const DEFAULT_STORE_NAME = "MARTHA";

const DEFAULT_FAVICON = "/MARTHA/favicon-64.png";

const STORE_SLOGAN = "Estilo sin límites";

// ==========================================
// COMPONENTE PRINCIPAL
// ==========================================

export default function StoreFavicon() {

    // Identidad inicial mientras carga la API.
    const [settings, setSettings] = useState<StoreSettings>({
        storeName: DEFAULT_STORE_NAME,
        faviconUrl: null,
    });

    // ==========================================
    // CARGAR CONFIGURACIÓN DE LA TIENDA
    // ==========================================

    useEffect(() => {

        // Permite cancelar la petición si el
        // componente se desmonta.
        const controller = new AbortController();

        const loadSettings = async () => {

            try {

                const res = await fetch("/api/store/settings", {
                    cache: "no-store",
                    signal: controller.signal,
                });

                // Conservamos los valores iniciales
                // si la API no responde correctamente.
                if (!res.ok) {
                    return;
                }

                const data = await res.json();

                if (controller.signal.aborted) {
                    return;
                }

                // Actualizamos la identidad visual
                // utilizando los datos del administrador.
                setSettings({
                    storeName:
                        typeof data.storeName === "string"
                            ? data.storeName.trim() || DEFAULT_STORE_NAME
                            : DEFAULT_STORE_NAME,

                    faviconUrl:
                        typeof data.faviconUrl === "string"
                            ? data.faviconUrl.trim() || null
                            : null,
                });

            } catch (error) {

                // Una petición cancelada no representa
                // un error de conexión.
                if (!controller.signal.aborted) {
                    console.error(
                        "Error cargando identidad de la tienda:",
                        error
                    );
                }
            }
        };

        void loadSettings();

        // Limpieza del efecto.
        return () => {
            controller.abort();
        };

    }, []);

    // ==========================================
    // IDENTIDAD DEL NAVEGADOR
    // ==========================================

    const pageTitle = `${settings.storeName} | ${STORE_SLOGAN}`;

    // Prioridad:
    // 1. Favicon configurado desde el administrador.
    // 2. Favicon local de MARTHA.
    const faviconUrl =
        settings.faviconUrl || DEFAULT_FAVICON;

    return (
        <Head>

            {/* Título de la pestaña del navegador */}
            <title>{pageTitle}</title>

            {/* Favicon principal de la tienda */}
            <link
                key="store-favicon"
                rel="icon"
                href={faviconUrl}
            />

            {/* Color de identidad del navegador */}
            <meta
                key="store-theme-color"
                name="theme-color"
                content="#111111"
            />

        </Head>
    );
}