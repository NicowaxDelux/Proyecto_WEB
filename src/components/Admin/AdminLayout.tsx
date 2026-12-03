import { ReactNode, useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import { FaTimes } from "react-icons/fa";
import AdminNavbar from "./AdminNavbar";
import AdminSidebar from "./AdminSidebar";

interface AdminLayoutProps {
    children: ReactNode;
}

export default function AdminLayout({ children }: AdminLayoutProps) {

    const router = useRouter();

    // ==========================================
    // ESTADOS Y REFERENCIAS
    // ==========================================

    const [checkingAuth, setCheckingAuth] = useState(true);
    const [menuOpen, setMenuOpen] = useState(false);
    const dialogRef = useRef<HTMLDialogElement>(null);
    const menuButtonRef = useRef<HTMLButtonElement>(null);

    // ==========================================
    // VERIFICAR ACCESO ADMINISTRATIVO
    // ==========================================

    useEffect(() => {
        const controller = new AbortController();

        const checkAdmin = async () => {
            const token = localStorage.getItem("token");

            if (!token) {
                void router.replace("/login");
                return;
            }

            try {
                const res = await fetch("/api/admin/dashboard", {
                    headers: { Authorization: `Bearer ${token}` },
                    cache: "no-store",
                    signal: controller.signal,
                });

                if (controller.signal.aborted) return;

                if (!res.ok) {
                    if (res.status === 401) {
                        localStorage.removeItem("token");
                        void router.replace("/login");
                        return;
                    }

                    // Incluye 403 y cualquier otro error.
                    void router.replace("/");
                    return;
                }

                setCheckingAuth(false);
            } catch (error) {
                if (controller.signal.aborted) return;
                console.error("Error al verificar el token ADMIN:", error);
                void router.replace("/");
            }
        };

        void checkAdmin();
        return () => controller.abort();
    }, [router]);

    // ==========================================
    // CONTROL DEL MENÚ MÓVIL
    // ==========================================

    useEffect(() => {
        const closeMenu = () => setMenuOpen(false);
        const desktop = window.matchMedia("(min-width: 1024px)");
        const handleResize = () => {
            if (desktop.matches) closeMenu();
        };

        router.events.on("routeChangeStart", closeMenu);
        desktop.addEventListener("change", handleResize);

        return () => {
            router.events.off("routeChangeStart", closeMenu);
            desktop.removeEventListener("change", handleResize);
        };
    }, [router.events]);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog || !menuOpen) return;

        // El diálogo nativo bloquea el foco fuera del menú.
        dialog.showModal();
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        return () => {
            if (dialog.open) dialog.close();
            document.body.style.overflow = previousOverflow;
            menuButtonRef.current?.focus();
        };
    }, [menuOpen]);

    // ==========================================
    // PANTALLA DE VERIFICACIÓN
    // ==========================================

    if (checkingAuth) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
                <p className="text-center text-gray-500">
                    Verificando acceso al panel de administración...
                </p>
            </div>
        );
    }

    // ==========================================
    // ESTRUCTURA RESPONSIVE
    // ==========================================

    return (
        <div className="flex min-h-screen bg-gray-50">

            {/* Sidebar permanente en computadores. */}
            <div className="hidden w-72 shrink-0 lg:flex lg:flex-col">
                <AdminSidebar />
            </div>

            {/* Menú móvil: Escape, fondo y botón permiten cerrarlo. */}
            <dialog
                ref={dialogRef}
                id="admin-mobile-menu"
                aria-label="Menú administrativo móvil"
                onCancel={(event) => {
                    event.preventDefault();
                    setMenuOpen(false);
                }}
                onClick={(event) => {
                    if (event.target === event.currentTarget) setMenuOpen(false);
                }}
                className="fixed inset-y-0 left-0 right-auto m-0 h-full max-h-none w-72 max-w-[85vw] overflow-y-auto bg-white p-0 backdrop:bg-black/50"
            >
                <div className="flex min-h-full flex-col">
                    <div className="flex justify-end border-b p-2">
                        <button
                            type="button"
                            aria-label="Cerrar menú"
                            onClick={() => setMenuOpen(false)}
                            className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-gray-100"
                        >
                            <FaTimes aria-hidden="true" />
                        </button>
                    </div>
                    {menuOpen && <AdminSidebar onNavigate={() => setMenuOpen(false)} />}
                </div>
            </dialog>

            {/* min-w-0 permite que el contenido se ajuste al ancho. */}
            <div className="flex min-w-0 flex-1 flex-col">
                <AdminNavbar
                    menuOpen={menuOpen}
                    onOpenMenu={() => setMenuOpen(true)}
                    menuButtonRef={menuButtonRef}
                />

                <main className="min-w-0 p-3 sm:p-5 lg:p-8">
                    {children}
                </main>
            </div>
        </div>
    );
}