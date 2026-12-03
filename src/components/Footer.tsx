import { useEffect, useState } from "react";
import Link from "next/link";
import { FiMail, FiTruck, FiRefreshCcw, FiInstagram, FiFacebook } from "react-icons/fi";
import { FaWhatsapp } from "react-icons/fa";

// ==========================================
// INFORMACIÓN PÚBLICA DE MARTHA
// ==========================================

type FooterSettings = {
    storeName: string;
    logoUrl: string | null;
    description: string | null;
    contactEmail: string | null;
    whatsapp: string | null;
    instagramUrl: string | null;
    facebookUrl: string | null;
    shippingInfo: string | null;
    returnPolicy: string | null;
};

const initialSettings: FooterSettings = {
    storeName: "MARTHA",
    logoUrl: null,
    description: null,
    contactEmail: null,
    whatsapp: null,
    instagramUrl: null,
    facebookUrl: null,
    shippingInfo: null,
    returnPolicy: null,
};

export default function Footer() {

    // ==========================================
    // ESTADOS
    // ==========================================

    const [settings, setSettings] =
        useState<FooterSettings>(initialSettings);

    // Si el logo no carga, mostramos el nombre de la tienda.
    const [logoError, setLogoError] = useState(false);

    const [activePolicy, setActivePolicy] =
        useState<"shipping" | "returns" | null>(null);

    // ==========================================
    // CARGAR CONFIGURACIÓN DESDE MYSQL
    // ==========================================

    useEffect(() => {

        let cancelled = false;

        const loadSettings = async () => {

            try {

                const res = await fetch("/api/store/settings", { cache: "no-store" });

                if (!res.ok) {
                    throw new Error(
                        "No se pudo cargar la información de la tienda"
                    );
                }

                const data = await res.json();

                if (!cancelled) {
                    setLogoError(false);
                    setSettings({
                        storeName: data.storeName || "MARTHA",
                        logoUrl: data.logoUrl || null,
                        description: data.description || null,
                        contactEmail: data.contactEmail || null,
                        whatsapp: data.whatsapp || null,
                        instagramUrl: data.instagramUrl || null,
                        facebookUrl: data.facebookUrl || null,
                        shippingInfo: data.shippingInfo || null,
                        returnPolicy: data.returnPolicy || null,
                    });
                }

            } catch (error) {

                console.error(
                    "Error cargando Footer:",
                    error
                );

            }
        };

        void loadSettings();

        return () => {
            cancelled = true;
        };

    }, []);

    // ==========================================
    // PREPARAR ENLACE DE WHATSAPP
    // ==========================================

    const digits = (settings.whatsapp || "").replace(/\D/g, "");
    // Los números locales colombianos requieren el prefijo 57.
    const whatsappNumber = digits.length === 10 ? `57${digits}` : digits;

    const whatsappUrl = whatsappNumber
        ? `https://wa.me/${whatsappNumber}`
        : null;

    // ==========================================
    // INTERFAZ
    // ==========================================

    return (
        <footer className="bg-[#111111] text-white">

            <div className="mx-auto max-w-7xl px-6 pb-8 pt-16 md:px-12">

                <div className="grid gap-10 md:grid-cols-3">

                    {/* ==================================
                        IDENTIDAD DE LA TIENDA
                    ================================== */}

                    <div>

                        {/* Misma identidad monocromática del Navbar. */}
                        <Link href="/" aria-label={`Inicio de ${settings.storeName}`} className="inline-flex max-w-full flex-col items-start">
                            {settings.logoUrl && !logoError ? (
                                <img
                                    src={settings.logoUrl}
                                    alt={settings.storeName}
                                    onError={() => setLogoError(true)}
                                    className="h-12 w-auto max-w-[210px] object-contain brightness-0 invert"
                                />
                            ) : (
                                <span className="break-words font-serif text-3xl uppercase tracking-[0.22em]">
                                    {settings.storeName}
                                </span>
                            )}
                            <span className="mt-2 text-[10px] uppercase tracking-[0.25em] text-[#E8E1D6]">
                                Estilo sin límites
                            </span>
                        </Link>

                        <p className="mt-6 max-w-sm text-sm leading-7 text-gray-300">
                            {settings.description ||
                                "Moda para cada estilo, cada momento y cada generación."}
                        </p>

                    </div>

                    {/* ==================================
                        ATENCIÓN AL CLIENTE
                    ================================== */}

                    <div>

                        <h3 className="mb-6 text-sm font-semibold uppercase tracking-[0.2em]">
                            Atención al cliente
                        </h3>

                        <div className="flex flex-col items-start gap-4 text-sm text-gray-300">

                            {whatsappUrl && (
                                <a
                                    href={whatsappUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-2 break-all transition hover:text-[#E8E1D6]"
                                >
                                    <FaWhatsapp aria-hidden="true" size={18} />
                                    WhatsApp
                                </a>
                            )}

                            {settings.contactEmail && (
                                <a href={`mailto:${settings.contactEmail}`} className="inline-flex items-center gap-2 break-all hover:text-[#E8E1D6]">
                                    <FiMail aria-hidden="true" className="shrink-0" />
                                    {settings.contactEmail}
                                </a>
                            )}

                            {settings.shippingInfo && (
                                <button
                                    type="button"
                                    onClick={() => setActivePolicy("shipping")}
                                    className="inline-flex items-center gap-2 text-left transition hover:text-[#E8E1D6]"
                                >
                                    <FiTruck aria-hidden="true" size={18} />
                                    Información de envíos
                                </button>
                            )}

                            {settings.returnPolicy && (
                                <button
                                    type="button"
                                    onClick={() => setActivePolicy("returns")}
                                    className="inline-flex items-center gap-2 text-left transition hover:text-[#E8E1D6]"
                                >
                                    <FiRefreshCcw aria-hidden="true" size={18} />
                                    Cambios y devoluciones
                                </button>
                            )}

                        </div>

                    </div>

                    {/* ==================================
                        REDES SOCIALES
                    ================================== */}

                    <div>

                        <h3 className="mb-6 text-sm font-semibold uppercase tracking-[0.2em]">
                            Síguenos
                        </h3>

                        <div className="flex flex-col items-start gap-4 text-sm text-gray-300">

                            {settings.instagramUrl && (
                                <a
                                    href={settings.instagramUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-2 break-all transition hover:text-[#E8E1D6]"
                                >
                                    <FiInstagram aria-hidden="true" size={18} />
                                    Instagram
                                </a>
                            )}

                            {settings.facebookUrl && (
                                <a
                                    href={settings.facebookUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-2 break-all transition hover:text-[#E8E1D6]"
                                >
                                    <FiFacebook aria-hidden="true" size={18} />
                                    Facebook
                                </a>
                            )}

                            {!settings.instagramUrl &&
                                !settings.facebookUrl && (
                                    <p className="text-xs text-gray-400">
                                        Próximamente
                                    </p>
                                )}

                        </div>

                    </div>

                </div>

                {/* ==================================
                    COPYRIGHT
                ================================== */}

                <div className="mt-12 border-t border-white/20 pt-6 text-center">
                    {/* Información comercial confirmada para MARTHA. */}
                    {settings.shippingInfo && (
                        <button type="button" onClick={() => setActivePolicy("shipping")} className="mb-4 inline-flex items-center gap-2 text-sm text-[#E8E1D6] hover:underline">
                            <FiTruck aria-hidden="true" /> Envíos a toda Colombia
                        </button>
                    )}

                    <p className="text-xs tracking-wide text-gray-400">
                        © {new Date().getFullYear()} {settings.storeName}.
                        Todos los derechos reservados.
                    </p>

                </div>

            </div>

            {/* ==================================
                VENTANA DE POLÍTICAS
            ================================== */}

            {activePolicy && (

                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
                    onClick={() => setActivePolicy(null)}
                >

                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="policy-title"
                        className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-6 text-gray-900 shadow-2xl md:p-8"
                        onClick={(event) => event.stopPropagation()}
                    >

                        <div className="flex items-start justify-between gap-4">

                            <h2
                                id="policy-title"
                                className="text-xl font-semibold"
                            >
                                {activePolicy === "shipping"
                                    ? "Información de envíos"
                                    : "Cambios y devoluciones"}
                            </h2>

                            <button
                                type="button"
                                onClick={() => setActivePolicy(null)}
                                aria-label="Cerrar ventana"
                                className="text-2xl text-gray-400 hover:text-black"
                            >
                                ×
                            </button>

                        </div>

                        <p className="mt-6 whitespace-pre-line break-words text-sm leading-7 text-gray-600">
                            {activePolicy === "shipping"
                                ? settings.shippingInfo
                                : settings.returnPolicy}
                        </p>

                    </div>

                </div>

            )}

        </footer>
    );
}