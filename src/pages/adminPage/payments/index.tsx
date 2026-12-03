import AdminLayout from "../../../components/Admin/AdminLayout";
import { useEffect, useRef, useState } from "react";
import { toast } from "react-hot-toast";

// ==========================================
// TIPOS Y FORMATO DE PAGOS
// ==========================================

type PaymentStatus = "PENDING" | "PAID" | "CANCELLED";

type Payment = {
    id: number;
    reference?: string | null;
    provider: string;
    amount: number;
    status: string;
    order?: {
        id: number;
        status?: string;
        user?: { email?: string | null } | null;
    } | null;
};

const formatCOP = (amount: number) =>
    new Intl.NumberFormat("es-CO", {
        style: "currency",
        currency: "COP",
        maximumFractionDigits: 0,
    }).format(amount);

const statusLabels: Record<PaymentStatus, string> = {
    PENDING: "PENDIENTE",
    PAID: "PAGADO",
    CANCELLED: "CANCELADO",
};

export default function PaymentsPage() {
    return (
        <AdminLayout>
            <PaymentsContent />
        </AdminLayout>
    );
}

// El contenido se monta después de verificar el acceso administrativo.
function PaymentsContent() {
    const [payments, setPayments] = useState<Payment[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");
    const [updatingPayment, setUpdatingPayment] = useState<number | null>(null);
    const operationInProgress = useRef(false);

    // ==========================================
    // 1. CONSULTAR PAGOS
    // ==========================================

    const loadPayments = async () => {
        setLoading(true);
        setLoadError("");

        try {
            const token = localStorage.getItem("token");
            if (!token) throw new Error("Debes iniciar sesión.");

            const res = await fetch("/api/admin/payments", {
                cache: "no-store",
                headers: { Authorization: `Bearer ${token}` },
            });
            const data = await res.json();

            if (!res.ok || !Array.isArray(data)) {
                throw new Error(data?.message || "No se pudieron cargar los pagos.");
            }

            setPayments(data);
        } catch (error) {
            console.error(error);
            setLoadError(error instanceof Error ? error.message : "Error al cargar los pagos.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void loadPayments();
    }, []);

    // ==========================================
    // 2. ACTUALIZAR ESTADO DEL PAGO
    // ==========================================

    const updatePaymentStatus = async (payment: Payment, newStatus: string) => {
        if (operationInProgress.current || loading || loadError) return;
        if (payment.status !== "PENDING" || payment.order?.status === "CANCELLED") return;
        if (newStatus !== "PAID" && newStatus !== "CANCELLED") return;

        // Confirmar la transferencia real antes de marcar como pagado.
        const message = newStatus === "PAID"
            ? `¿Confirmas que verificaste la recepción de ${formatCOP(payment.amount)} del pago #${payment.id}?`
            : `¿Deseas cancelar el pago #${payment.id}? Esto no equivale a cancelar el pedido ni a devolver dinero.`;

        if (!window.confirm(message)) return;

        operationInProgress.current = true;
        setUpdatingPayment(payment.id);

        try {
            const token = localStorage.getItem("token");
            if (!token) throw new Error("Debes iniciar sesión.");

            const res = await fetch(`/api/admin/payments/${payment.id}`, {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ status: newStatus }),
            });
            const data = await res.json();

            if (!res.ok) {
                toast.error(data?.message || "Error al actualizar el pago.");
            } else {
                toast.success("Estado del pago actualizado correctamente.");
            }
        } catch (error) {
            console.error(error);
            toast.error("No se pudo confirmar la actualización del pago.");
        } finally {
            // Consultar el estado real incluso si la respuesta se perdió.
            await loadPayments();
            operationInProgress.current = false;
            setUpdatingPayment(null);
        }
    };

    // ==========================================
    // 3. INTERFAZ RESPONSIVE
    // ==========================================

    return (
        <div className="min-w-0 space-y-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h1 className="text-2xl font-semibold sm:text-4xl">Pagos</h1>
                    <p className="mt-2 text-gray-500">Consulta los pagos realizados por los clientes.</p>
                </div>
                <button
                    type="button"
                    disabled={loading || updatingPayment !== null}
                    onClick={() => void loadPayments()}
                    className="min-h-[44px] w-full rounded-xl border bg-white px-5 py-3 text-sm font-medium disabled:opacity-50 sm:w-auto"
                >
                    {loading ? "Actualizando..." : "Actualizar pagos"}
                </button>
            </div>

            {loadError && (
                <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                    {loadError} Actualiza los pagos antes de modificarlos.
                </p>
            )}

            {loading && payments.length === 0 && (
                <p className="rounded-xl border bg-white p-6 text-center text-gray-500">Cargando pagos...</p>
            )}

            {!loading && !loadError && payments.length === 0 && (
                <p className="rounded-xl border bg-white p-6 text-center text-gray-500">No hay pagos registrados.</p>
            )}

            {payments.length > 0 && (
                <div className="min-w-0 xl:overflow-x-auto xl:rounded-2xl xl:border xl:bg-white">
                    {/* Una sola lista: tarjetas móviles y tabla de escritorio. */}
                    <table role="table" className="block w-full xl:table xl:min-w-[800px]">
                        <thead className="hidden border-b bg-gray-50 xl:table-header-group">
                            <tr className="text-left">
                                {['Referencia', 'Correo', 'Método', 'Monto', 'Estado'].map((label) => (
                                    <th key={label} scope="col" className="p-4">{label}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody role="rowgroup" className="block space-y-3 xl:table-row-group xl:space-y-0">
                            {payments.map((payment) => {
                                const disabled = loading || Boolean(loadError) || updatingPayment !== null || payment.status !== "PENDING" || payment.order?.status === "CANCELLED";
                                const knownStatus = Object.prototype.hasOwnProperty.call(statusLabels, payment.status);

                                return (
                                    <tr key={payment.id} role="row" className="block min-w-0 rounded-2xl border bg-white p-3 xl:table-row xl:rounded-none xl:border-0 xl:border-b xl:p-0 xl:last:border-b-0">
                                        <PaymentCell label="Referencia">{payment.reference || `Pago #${payment.id}`}</PaymentCell>
                                        <PaymentCell label="Correo">{payment.order?.user?.email || "Sin correo"}</PaymentCell>
                                        <PaymentCell label="Método">{payment.provider}</PaymentCell>
                                        <PaymentCell label="Monto"><span className="font-semibold">{formatCOP(payment.amount)}</span></PaymentCell>
                                        <PaymentCell label="Estado">
                                            <select
                                                aria-label={`Estado del pago ${payment.id}`}
                                                value={payment.status}
                                                disabled={disabled}
                                                onChange={(event) => void updatePaymentStatus(payment, event.target.value)}
                                                className="min-h-[44px] w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black disabled:opacity-60 xl:w-auto"
                                            >
                                                {!knownStatus && <option value={payment.status}>{payment.status}</option>}
                                                <option value="PENDING">PENDIENTE</option>
                                                <option value="PAID">PAGADO</option>
                                                <option value="CANCELLED">CANCELADO</option>
                                            </select>
                                            {updatingPayment === payment.id && <p className="mt-1 text-xs text-gray-500">Actualizando...</p>}
                                        </PaymentCell>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}

// Celda reutilizable: muestra su etiqueta cuando la tabla se convierte en tarjetas.
function PaymentCell({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <td role="cell" className="block min-w-0 border-b border-gray-100 py-3 text-sm [overflow-wrap:anywhere] last:border-b-0 xl:table-cell xl:border-0 xl:p-4">
            <span className="mb-1 block text-xs font-medium text-gray-500 xl:hidden">{label}</span>
            {children}
        </td>
    );
}
