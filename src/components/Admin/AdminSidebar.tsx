import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";

import {
    FaBox,
    FaClipboardList,
    FaCog,
    FaHome,
    FaSignOutAlt,
    FaUsers,
    FaMoneyBillWave,
} from "react-icons/fa";

// ==========================================
// TIPADO DE LA IDENTIDAD DE LA TIENDA
// ==========================================

type StoreIdentity = {
    storeName: string;
    logoUrl: string | null;
};

// ==========================================
// COMPONENTE PRINCIPAL
// ==========================================

interface AdminSidebarProps {
    onNavigate?: () => void;
}

export default function AdminSidebar({ onNavigate }: AdminSidebarProps) {

    const router = useRouter();

    // Identidad inicial del administrador.
    const [store, setStore] = useState<StoreIdentity>({
        storeName: "MARTHA",
        logoUrl: null,
    });

    // Controla posibles errores al cargar el logo.
    const [logoError, setLogoError] = useState(false);

    // ==========================================
    // MENÚ ADMINISTRATIVO
    // ==========================================

    // Conservamos todas las rutas existentes.
    const menu = [
        {
            name: "Dashboard",
            href: "/adminPage",
            icon: FaHome,
        },
        {
            name: "Productos",
            href: "/adminPage/products",
            icon: FaBox,
        },
        {
            name: "Pedidos",
            href: "/adminPage/orders",
            icon: FaClipboardList,
        },
        {
            name: "Pagos",
            href: "/adminPage/payments",
            icon: FaMoneyBillWave,
        },
        {
            name: "Usuarios",
            href: "/adminPage/users",
            icon: FaUsers,
        },
        {
            name: "Configuración",
            href: "/adminPage/settings",
            icon: FaCog,
        },
    ];

    // ==========================================
    // CARGAR IDENTIDAD VISUAL
    // ==========================================

    useEffect(() => {

        const controller = new AbortController();

        const loadSettings = async () => {

            try {

                const res = await fetch("/api/store/settings", {
                    cache: "no-store",
                    signal: controller.signal,
                });

                if (!res.ok) {
                    return;
                }

                const data = await res.json();

                if (controller.signal.aborted) {
                    return;
                }

                // Utilizamos la misma configuración
                // del Navbar y Footer.
                setStore({
                    storeName:
                        typeof data.storeName === "string"
                            ? data.storeName.trim() || "MARTHA"
                            : "MARTHA",

                    logoUrl:
                        typeof data.logoUrl === "string"
                            ? data.logoUrl.trim() || null
                            : null,
                });

                setLogoError(false);

            } catch (error) {

                if (!controller.signal.aborted) {
                    console.error(
                        "Error cargando identidad administrativa:",
                        error
                    );
                }
            }
        };

        void loadSettings();

        // Cancelamos la petición al desmontar
        // el componente.
        return () => {
            controller.abort();
        };

    }, []);

    // ==========================================
    // IDENTIFICAR LA RUTA ACTIVA
    // ==========================================

    const isActiveRoute = (href: string) => {

        // Dashboard solamente estará activo
        // cuando estemos en su ruta principal.
        if (href === "/adminPage") {
            return router.pathname === href;
        }

        // También reconoce las páginas internas.
        // Ejemplo: /adminPage/products/create
        return (
            router.pathname === href ||
            router.pathname.startsWith(`${href}/`)
        );
    };

    // ==========================================
    // CERRAR SESIÓN
    // ==========================================

    const logout = () => {

        // Conservamos nuestro sistema JWT.
        localStorage.removeItem("token");
        onNavigate?.();

        // Redirigimos al inicio de sesión.
        void router.push("/login");
    };

    // ==========================================
    // INTERFAZ DEL ADMINISTRADOR
    // ==========================================

    return (

        <aside
            className="
                flex min-h-full w-full shrink-0
                flex-col border-r border-[#E8E1D6]
                bg-white shadow-sm
            "
        >

            {/* =====================================
                IDENTIDAD VISUAL MARTHA
            ====================================== */}

            <div
                className="
                    flex min-h-[120px] flex-col
                    items-center justify-center
                    border-b border-[#E8E1D6]
                    px-6 py-6
                "
            >

                <Link
                    href="/adminPage"
                    onClick={onNavigate}
                    className="flex flex-col items-center"
                >

                    {store.logoUrl && !logoError ? (

                        <img
                            src={store.logoUrl}
                            alt={store.storeName}
                            onError={() => setLogoError(true)}
                            className="
                                h-12 w-auto max-w-[210px]
                                object-contain brightness-0
                            "
                        />

                    ) : (

                        // Nombre alternativo si el logo
                        // no existe o presenta errores.
                        <span
                            className="
                                break-all text-center font-serif text-3xl uppercase lg:text-4xl
                                tracking-[0.20em] text-[#111111]
                            "
                        >
                            {store.storeName}
                        </span>

                    )}

                    <span
                        className="
                            mt-3 text-[10px] font-medium
                            uppercase tracking-[0.25em]
                            text-[#71695F]
                        "
                    >
                        Administración
                    </span>

                </Link>

            </div>

            {/* =====================================
                MENÚ PRINCIPAL
            ====================================== */}

            <nav
                aria-label="Menú administrativo"
                className="flex-1 space-y-2 px-4 py-6"
            >

                <p
                    className="
                        mb-4 px-3 text-[10px]
                        font-semibold uppercase
                        tracking-[0.20em] text-gray-500
                    "
                >
                    Menú principal
                </p>

                {menu.map((item) => {

                    const Icon = item.icon;

                    const active = isActiveRoute(item.href);

                    return (

                        <Link
                            key={item.href}
                            href={item.href}
                            onClick={onNavigate}
                            aria-current={
                                active ? "page" : undefined
                            }
                            className={`
                                flex items-center gap-3
                                rounded-xl px-4 py-3
                                text-sm font-medium
                                transition-colors duration-200
                                focus-visible:outline
                                focus-visible:outline-2
                                focus-visible:outline-offset-2
                                focus-visible:outline-[#8A8278]

                                ${
                                    active
                                        ? "bg-[#111111] text-white"
                                        : "text-[#414141] hover:bg-[#F8F6F2] hover:text-black"
                                }
                            `}
                        >

                            <Icon
                                className="shrink-0 text-base"
                                aria-hidden="true"
                            />

                            <span>{item.name}</span>

                        </Link>

                    );
                })}

            </nav>

            {/* =====================================
                INFORMACIÓN ADMINISTRATIVA
            ====================================== */}

            <div
                className="
                    border-t border-[#E8E1D6]
                    p-4
                "
            >

                <div className="mb-4 flex items-center gap-3">

                    {/* Avatar administrativo */}
                    <div
                        className="
                            flex h-11 w-11 shrink-0
                            items-center justify-center
                            rounded-full bg-[#E8E1D6]
                            font-serif text-xl text-[#111111]
                        "
                        aria-hidden="true"
                    >
                        M
                    </div>

                    <div className="min-w-0">

                        <p
                            className="
                                text-sm font-semibold
                                text-[#111111]
                            "
                        >
                            Administrador
                        </p>

                        <p className="text-xs text-gray-500">
                            Panel de gestión
                        </p>

                    </div>

                </div>

                {/* =====================================
                    BOTÓN CERRAR SESIÓN
                ====================================== */}

                <button
                    type="button"
                    onClick={logout}
                    className="
                        flex w-full items-center gap-3
                        rounded-xl px-4 py-3
                        text-sm font-medium text-red-700
                        transition-colors duration-200
                        hover:bg-red-50
                        focus-visible:outline
                        focus-visible:outline-2
                        focus-visible:outline-red-700
                    "
                >

                    <FaSignOutAlt aria-hidden="true" />

                    <span>Cerrar sesión</span>

                </button>

            </div>

        </aside>

    );
}