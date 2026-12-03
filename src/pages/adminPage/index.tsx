import AdminLayout from "../../components/Admin/AdminLayout";
import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/router";
import {
    FaBoxOpen,
    FaShoppingBag,
    FaDollarSign,
    FaExclamationTriangle,
    FaPlus,
} from "react-icons/fa";

// ==========================================
// TIPOS DE DATOS
// ==========================================

interface DashboardStats {
    totalProducts: number;
    totalOrders: number;
    totalSales: number;
    lowStock: number;
}

interface CardProps {
    icon: ReactNode;
    title: string;
    value: string;
    warning?: boolean;
    className?: string;
}

// Formato de moneda colombiana sin decimales.
const formatCOP = (value: number) =>
    new Intl.NumberFormat("es-CO", {
        style: "currency",
        currency: "COP",
        maximumFractionDigits: 0,
        minimumFractionDigits: 0,
    }).format(value);

// ==========================================
// COMPONENTE PRINCIPAL
// ==========================================

export default function AdminDashboard() {
    return (
        <AdminLayout>
            <DashboardContent />
        </AdminLayout>
    );
}

// El contenido se monta después de verificar el acceso en AdminLayout.
function DashboardContent() {
    const router = useRouter();

    // ==========================================
    // ESTADOS DEL DASHBOARD
    // ==========================================

    const [stats, setStats] = useState<DashboardStats | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [attempt, setAttempt] = useState(0);

    // ==========================================
    // CARGAR ESTADÍSTICAS
    // ==========================================

    useEffect(() => {
        const controller = new AbortController();

        const loadDashboard = async () => {
            setLoading(true);
            setError("");
            setStats(null);

            try {
                const token = localStorage.getItem("token");

                if (!token) {
                    void router.replace("/login");
                    return;
                }

                const res = await fetch("/api/admin/dashboard", {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                    cache: "no-store",
                    signal: controller.signal,
                });

                if (controller.signal.aborted) return;

                if (res.status === 401) {
                    if (localStorage.getItem("token") === token) {
                        localStorage.removeItem("token");
                    }
                    void router.replace("/login");
                    return;
                }

                if (res.status === 403) {
                    void router.replace("/");
                    return;
                }

                if (!res.ok) {
                    throw new Error("No se pudieron cargar las estadísticas.");
                }

                const data = await res.json();

                if (controller.signal.aborted) return;

                // Conservamos los cuatro campos de la API existente.
                if (
                    !data ||
                    ![data.totalProducts, data.totalOrders,
                        data.totalSales, data.lowStock].every(
                        (value) => typeof value === "number" && Number.isFinite(value)
                    )
                ) {
                    throw new Error("La respuesta del Dashboard no es válida.");
                }

                setStats(data);
            } catch (error) {
                if (controller.signal.aborted) return;
                console.error("Error cargando Dashboard:", error);
                setError("No pudimos cargar las estadísticas. Intenta nuevamente.");
            } finally {
                if (!controller.signal.aborted) setLoading(false);
            }
        };

        void loadDashboard();

        // Evitamos actualizar el estado al salir de la página.
        return () => controller.abort();
    }, [router, attempt]);

    // ==========================================
    // INTERFAZ RESPONSIVE
    // ==========================================

    return (
        <div className="min-w-0 space-y-6 sm:space-y-8">
            {/* ENCABEZADO */}
            <section>
                <h2 className="text-2xl font-semibold text-[#111111] sm:text-3xl xl:text-4xl">
                    Bienvenido al panel
                </h2>
                <p className="mt-2 text-sm text-gray-500 sm:text-base">
                    Aquí puedes administrar desde un solo lugar
                </p>
            </section>

            {/* ESTADO DE CARGA Y ERRORES */}
            {loading && (
                <p role="status" className="text-sm text-gray-500">
                    Cargando estadísticas...
                </p>
            )}

            {error && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4">
                    <p className="text-sm text-red-800">{error}</p>
                    <button
                        type="button"
                        onClick={() => setAttempt((previous) => previous + 1)}
                        className="mt-3 min-h-[44px] rounded-lg border border-red-300 px-4 text-sm font-medium text-red-800"
                    >
                        Reintentar
                    </button>
                </div>
            )}

            {/* TARJETAS DE ESTADÍSTICAS */}
            <section
                aria-label="Estadísticas de la tienda"
                aria-busy={loading}
                className="grid grid-cols-2 gap-3 sm:gap-5 2xl:grid-cols-4"
            >
                <Card
                    icon={<FaBoxOpen />}
                    title="Productos"
                    value={stats ? String(stats.totalProducts) : "—"}
                />

                <Card
                    icon={<FaShoppingBag />}
                    title="Pedidos"
                    value={stats ? String(stats.totalOrders) : "—"}
                />

                {/* En celulares, la cifra de ventas ocupa todo el ancho. */}
                <Card
                    icon={<FaDollarSign />}
                    title="Ventas"
                    value={stats ? formatCOP(stats.totalSales) : "—"}
                    className="col-span-2 sm:col-span-1"
                />

                <Card
                    icon={<FaExclamationTriangle />}
                    title="Stock bajo"
                    value={stats ? String(stats.lowStock) : "—"}
                    warning={Boolean(stats && stats.lowStock > 0)}
                    className="col-span-2 sm:col-span-1"
                />
            </section>

            {/* ACCIONES RÁPIDAS */}
            <section className="rounded-2xl border border-[#E8E1D6] bg-white p-4 sm:p-6 lg:p-8">
                <h3 className="text-lg font-semibold text-[#111111] sm:text-xl">
                    Acciones rápidas
                </h3>

                <div className="mt-4 flex flex-col gap-3 sm:mt-6 sm:flex-row sm:flex-wrap">
                    <button
                        type="button"
                        onClick={() => void router.push("/adminPage/products/create")}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#111111] px-6 py-3 text-sm font-medium text-white transition hover:opacity-90 sm:w-auto sm:text-base"
                    >
                        <FaPlus aria-hidden="true" />
                        Nuevo Producto
                    </button>
                </div>
            </section>
        </div>
    );
}

// ==========================================
// COMPONENTE REUTILIZABLE: TARJETA
// ==========================================

function Card({
    icon,
    title,
    value,
    warning = false,
    className = "",
}: CardProps) {
    return (
        <div className={`min-w-0 rounded-2xl border border-[#E8E1D6] bg-white p-3 sm:p-5 xl:p-6 ${className}`}>
            <div
                aria-hidden="true"
                className={`mb-3 flex h-10 w-10 items-center justify-center rounded-xl text-lg sm:mb-5 sm:h-12 sm:w-12 sm:text-xl ${
                    warning ? "bg-amber-100 text-amber-800" : "bg-[#F0ECE6] text-[#414141]"
                }`}
            >
                {icon}
            </div>

            <p className="text-sm text-gray-500 sm:text-base">
                {title}
            </p>

            <p className="mt-2 text-xl font-bold tabular-nums text-[#111111] sm:text-2xl xl:text-3xl [overflow-wrap:anywhere]">
                {value}
            </p>
        </div>
    );
}