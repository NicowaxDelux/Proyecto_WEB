import { RefObject } from "react";
import { useRouter } from "next/router";
import { FaBars, FaSignOutAlt } from "react-icons/fa";

// ==========================================
// PROPIEDADES DE LA BARRA SUPERIOR
// ==========================================

interface AdminNavbarProps {
    menuOpen: boolean;
    onOpenMenu: () => void;
    menuButtonRef: RefObject<HTMLButtonElement | null>;
}

export default function AdminNavbar({
    menuOpen,
    onOpenMenu,
    menuButtonRef,
}: AdminNavbarProps) {

    const router = useRouter();

    // Conservamos el cierre de sesión JWT.
    const logout = () => {
        localStorage.removeItem("token");
        void router.push("/login");
    };

    // ==========================================
    // INTERFAZ RESPONSIVE
    // ==========================================

    return (
        <header className="flex min-h-16 items-center justify-between gap-2 border-b border-gray-200 bg-white px-3 py-3 sm:px-5 lg:min-h-24 lg:px-10">

            {/* Menú hamburguesa e información del panel. */}
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
                <button
                    ref={menuButtonRef}
                    type="button"
                    onClick={onOpenMenu}
                    aria-label="Abrir menú administrativo"
                    aria-expanded={menuOpen}
                    aria-controls="admin-mobile-menu"
                    aria-haspopup="dialog"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-gray-200 lg:hidden"
                >
                    <FaBars aria-hidden="true" />
                </button>

                <div className="min-w-0">
                    <h1 className="text-sm font-semibold text-gray-900 sm:text-xl xl:text-3xl">
                        Panel de administración
                    </h1>
                    <p className="mt-1 hidden text-sm text-gray-500 sm:block">
                        Gestiona productos, pedidos y ventas
                    </p>
                </div>
            </div>

            {/* Acciones rápidas: elementos secundarios en pantallas amplias. */}
            <div className="flex shrink-0 items-center gap-2 xl:gap-6">
                <div className="hidden items-center gap-2 rounded-full bg-green-50 px-4 py-2 2xl:flex">
                    <div className="h-3 w-3 rounded-full bg-green-500" />
                    <span className="text-sm font-medium text-green-700">
                        Sistema Online
                    </span>
                </div>

                <span className="hidden text-sm text-gray-500 xl:block">
                    {new Date().toLocaleDateString("es-CO")}
                </span>

                <button
                    type="button"
                    onClick={logout}
                    aria-label="Cerrar sesión"
                    className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-gray-300 px-3 py-2 transition-colors hover:bg-black hover:text-white sm:px-5"
                >
                    <FaSignOutAlt aria-hidden="true" />
                    <span className="hidden sm:inline">Salir</span>
                </button>
            </div>
        </header>
    );
}