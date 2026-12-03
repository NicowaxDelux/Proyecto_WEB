import Link from "next/link";
import { useCart } from "../context/CartContext";
import { useEffect, useState } from "react";
import { useRouter } from "next/router";

import {
    FiShoppingBag,
    FiUser,
    FiLogOut,
    FiPackage,
} from "react-icons/fi";

// ==========================================
// IDENTIDAD DE LA TIENDA
// ==========================================

type StoreIdentity = {
    storeName: string;
    logoUrl: string | null;
};

export default function Navbar() {

    const { openCart, cartItems } = useCart();
    const router = useRouter();

    // Navbar transparente en la portada.
    // Navbar blanco en las páginas internas.
    const isHome = router.pathname === "/";

    // ==========================================
    // ESTADOS
    // ==========================================

    const [isLoggedIn, setIsLoggedIn] = useState(false);

    const [logoError, setLogoError] = useState(false);

    const [store, setStore] = useState<StoreIdentity>({
        storeName: "MARTHA",
        logoUrl: null,
    });

    // Calculamos la cantidad total de productos
    // sin modificar nuestro contexto del carrito.

    const totalItems = cartItems.reduce(
        (acc, item) => acc + item.quantity,
        0
    );

    // ==========================================
    // COMPROBAR INICIO DE SESIÓN
    // ==========================================

    useEffect(() => {

        const checkLogin = () => {

            const token = localStorage.getItem("token");

            setIsLoggedIn(!!token);
        };

        checkLogin();

        // Actualizamos la sesión al navegar.
        router.events.on(
            "routeChangeComplete",
            checkLogin
        );

        // Comprobamos cambios desde otras pestañas.
        window.addEventListener("storage", checkLogin);

        return () => {

            router.events.off(
                "routeChangeComplete",
                checkLogin
            );

            window.removeEventListener(
                "storage",
                checkLogin
            );
        };

    }, [router.events]);

    // ==========================================
    // CARGAR IDENTIDAD DESDE MYSQL
    // ==========================================

    useEffect(() => {

        const controller = new AbortController();

        const loadStore = async () => {

            try {

                const res = await fetch(
                    "/api/store/settings",
                    {
                        cache: "no-store",
                        signal: controller.signal,
                    }
                );

                if (!res.ok) {
                    throw new Error(
                        "No se pudo cargar la tienda"
                    );
                }

                const data = await res.json();

                if (controller.signal.aborted) return;

                setStore({
                    storeName:
                        data.storeName || "MARTHA",

                    logoUrl:
                        data.logoUrl || null,
                });

                setLogoError(false);

            } catch (error) {

                if (controller.signal.aborted) return;

                console.error(
                    "Error cargando identidad de la tienda:",
                    error
                );
            }
        };

        void loadStore();

        return () => controller.abort();

    }, []);

    // ==========================================
    // CERRAR SESIÓN
    // ==========================================

    const handleLogout = () => {

        localStorage.removeItem("token");

        setIsLoggedIn(false);

        router.push("/login");
    };

    // ==========================================
    // ESTILOS DINÁMICOS
    // ==========================================

    const navClass = isHome

        ? "absolute left-0 top-0 z-30 w-full bg-transparent text-white"

        : "relative z-30 w-full border-b border-gray-100 bg-white text-[#111111]";

    // Colores de los enlaces según la página.

    const linkClass = `
        inline-flex items-center justify-center gap-2
        whitespace-nowrap
        text-sm font-medium
        transition-colors duration-200
        focus-visible:outline
        focus-visible:outline-2
        focus-visible:outline-offset-4
        ${
            isHome
                ? "text-white/90 hover:text-[#E8E1D6]"
                : "text-gray-600 hover:text-black"
        }
    `;

    // ==========================================
    // INTERFAZ DEL NAVBAR
    // ==========================================

    return (

        <nav
            className={navClass}
            aria-label="Navegación principal"
        >

            <div
                className="
                    mx-auto flex w-full max-w-7xl
                    flex-col items-center justify-between
                    gap-4 px-4 py-4
                    sm:px-6
                    md:flex-row md:gap-6
                    md:px-12 md:py-6
                "
            >

                {/* ==========================================
                    IDENTIDAD VISUAL DE MARTHA
                ========================================== */}

                <Link
                    href="/"
                    aria-label={`Inicio de ${store.storeName}`}
                    className="
                        flex min-w-0 shrink-0
                        flex-col items-center
                        justify-center
                        md:items-start
                    "
                >

                    {/* Logo configurado desde el administrador.
                        Utilizamos una versión monocromática
                        para adaptarlo a fondos claros y oscuros. */}

                    {store.logoUrl && !logoError ? (

                        <img
                            src={store.logoUrl}
                            alt={store.storeName}
                            onError={() => setLogoError(true)}
                            className={`
                                h-9 w-auto max-w-[180px]
                                object-contain
                                sm:h-10
                                md:h-12 md:max-w-[210px]
                                ${
                                    isHome
                                        ? "brightness-0 invert"
                                        : "brightness-0"
                                }
                            `}
                        />

                    ) : (

                        // Nombre alternativo si todavía no
                        // tenemos logo o la imagen no carga.

                        <span
                            className="
                                block font-serif
                                text-3xl font-normal
                                uppercase leading-none
                                tracking-[0.22em]
                                sm:text-4xl
                                md:text-[40px]
                            "
                        >
                            {store.storeName}
                        </span>

                    )}

                    {/* Eslogan oficial de nuestra marca. */}

                    <span
                        className={`
                            mt-2 block text-center
                            text-[9px] font-medium
                            uppercase tracking-[0.25em]
                            sm:text-[10px]
                            ${
                                isHome
                                    ? "text-[#E8E1D6]"
                                    : "text-[#8A8278]"
                            }
                        `}
                    >
                        Estilo sin límites
                    </span>

                </Link>

                {/* ==========================================
                    NAVEGACIÓN DE LA TIENDA
                ========================================== */}

                <div
                    className="
                        flex w-full flex-wrap
                        items-center justify-center
                        gap-x-5 gap-y-3
                        sm:gap-x-7
                        md:w-auto md:justify-end
                        lg:gap-x-8
                    "
                >

                    {/* PRODUCTOS
                        Ahora lleva directamente al catálogo. */}

                    <Link
                        href="/#productos"
                        className={linkClass}
                    >
                        Productos
                    </Link>

                    {/* ==========================================
                        CARRITO DE COMPRAS
                    ========================================== */}

                    <button
                        type="button"
                        onClick={openCart}
                        aria-label={`Abrir carrito, ${totalItems} productos`}
                        className={linkClass}
                    >

                        <span className="relative">

                            <FiShoppingBag
                                size={21}
                                aria-hidden="true"
                            />

                            {/* Contador dinámico del carrito. */}

                            {totalItems > 0 && (

                                <span
                                    className="
                                        absolute -right-2.5
                                        -top-2.5
                                        flex h-[18px]
                                        min-w-[18px]
                                        items-center
                                        justify-center
                                        rounded-full
                                        bg-[#E8E1D6]
                                        px-1 text-[10px]
                                        font-semibold
                                        text-[#111111]
                                    "
                                >
                                    {totalItems}
                                </span>

                            )}

                        </span>

                        <span className="hidden sm:inline">
                            Carrito
                        </span>

                    </button>

                    {/* ==========================================
                        USUARIO SIN SESIÓN
                    ========================================== */}

                    {!isLoggedIn && (

                        <Link
                            href="/login"
                            className={linkClass}
                        >

                            <FiUser
                                size={20}
                                aria-hidden="true"
                            />

                            <span>
                                Iniciar sesión
                            </span>

                        </Link>

                    )}

                    {/* ==========================================
                        USUARIO CON SESIÓN
                    ========================================== */}

                    {isLoggedIn && (

                        <>

                            {/* Historial de pedidos. */}

                            <Link
                                href="/my-orders"
                                className={linkClass}
                            >

                                <FiPackage
                                    size={19}
                                    aria-hidden="true"
                                />

                                <span>
                                    Mis pedidos
                                </span>

                            </Link>

                            {/* Separador visual en escritorio. */}

                            <span
                                aria-hidden="true"
                                className={`
                                    hidden h-5 w-px lg:block
                                    ${
                                        isHome
                                            ? "bg-white/20"
                                            : "bg-gray-200"
                                    }
                                `}
                            />

                            {/* Cerrar sesión. */}

                            <button
                                type="button"
                                onClick={handleLogout}
                                className={linkClass}
                                aria-label="Cerrar sesión"
                            >

                                <FiLogOut
                                    size={19}
                                    aria-hidden="true"
                                />

                                <span className="hidden lg:inline">
                                    Cerrar sesión
                                </span>

                            </button>

                        </>

                    )}

                </div>

            </div>

        </nav>
    );
}
