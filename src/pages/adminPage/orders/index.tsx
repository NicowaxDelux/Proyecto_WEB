import AdminLayout from "../../../components/Admin/AdminLayout";
import { useEffect, useRef, useState } from "react";
import { toast } from "react-hot-toast";

// ==========================================
// TIPOS DE DATOS
// ==========================================

type Payment = {
    id: number;
    status: string;
    provider: string;
    amount: number;
};

type Order = {
    id: number;
    status: string;
    totalAmount: number;
    createdAt: string;

    expiresAt: string | null;
    expiredAt: string | null;
    paymentUnderReview: boolean;

    user: {
        id: number;
        name: string | null;
        email: string;
    } | null;

    payment: Payment[];
};

type ReservationAction =
    | "START_REVIEW"
    | "END_REVIEW"
    | "EXTEND_RESERVATION";

type ExtensionMinutes = 15 | 30 | 60;

// ==========================================
// CONFIGURACIÓN DE RESERVAS
// ==========================================

const EXTENSION_OPTIONS: ExtensionMinutes[] = [
    15,
    30,
    60,
];

const MAX_RESERVATION_MINUTES = 120;

const MINUTE_MS = 60 * 1000;

// ==========================================
// PÁGINA ADMINISTRATIVA DE PEDIDOS
// ==========================================

export default function OrdersPage() {

    const [orders, setOrders] = useState<Order[]>([]);

    const [loading, setLoading] = useState(true);

    const [loadError, setLoadError] = useState("");

    const [updatingOrder, setUpdatingOrder] =
        useState<number | null>(null);

    // ==========================================
    // ESTADO DEL ACCORDION
    // ==========================================

    // Guarda el ID del pedido desplegado.
    // null significa que todos están cerrados.

    const [expandedOrderId, setExpandedOrderId] =
        useState<number | null>(null);

    // Selección independiente de minutos
    // para cada pedido.

    const [extensionSelections, setExtensionSelections] =
        useState<Record<number, ExtensionMinutes>>({});

    // Hora actual para los contadores.

    const [currentTime, setCurrentTime] =
        useState(Date.now);

    // Evitar operaciones simultáneas
    // desde esta página.

    const operationInProgress = useRef(false);

    // ==========================================
    // ABRIR O CERRAR ACCORDION
    // ==========================================

    const toggleReservation = (orderId: number) => {

        setExpandedOrderId((previous) =>

            previous === orderId
                ? null
                : orderId

        );
    };

    // ==========================================
    // FORMATO DE PRECIOS
    // ==========================================

    const formatCOP = (amount: number) => {

        return new Intl.NumberFormat("es-CO", {
            style: "currency",
            currency: "COP",
            maximumFractionDigits: 0,
        }).format(amount);
    };

    // ==========================================
    // FORMATO DE FECHAS
    // ==========================================

    const formatDate = (date: string) => {

        return new Date(date).toLocaleString(
            "es-CO",
            {
                timeZone: "America/Bogota",
                dateStyle: "short",
                timeStyle: "short",
            }
        );
    };

    // ==========================================
    // CALCULAR TIEMPO RESTANTE
    // ==========================================

    const getRemainingTime = (
        expiresAt: string | null
    ) => {

        if (!expiresAt) return 0;

        const expirationTime =
            new Date(expiresAt).getTime();

        if (!Number.isFinite(expirationTime)) {
            return 0;
        }

        return Math.max(
            0,
            expirationTime - currentTime
        );
    };

    // ==========================================
    // FORMATO HH:MM:SS
    // ==========================================

    const formatRemainingTime = (
        milliseconds: number
    ) => {

        const totalSeconds = Math.max(
            0,
            Math.ceil(milliseconds / 1000)
        );

        const hours = Math.floor(
            totalSeconds / 3600
        );

        const minutes = Math.floor(
            (totalSeconds % 3600) / 60
        );

        const seconds = totalSeconds % 60;

        return [
            hours,
            minutes,
            seconds,
        ]
            .map((value) =>
                String(value).padStart(2, "0")
            )
            .join(":");
    };

    // ==========================================
    // 1. CARGAR PEDIDOS
    // ==========================================

    const loadOrders = async () => {

        setLoading(true);
        setLoadError("");

        try {

            const token =
                localStorage.getItem("token");

            if (!token) {

                throw new Error(
                    "Debes iniciar sesión."
                );
            }

            const res = await fetch(
                "/api/admin/orders",
                {
                    cache: "no-store",

                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                }
            );

            const data = await res.json();

            if (!res.ok) {

                throw new Error(
                    data.message ||
                    "No se pudieron cargar los pedidos."
                );
            }

            // Validar respuesta de la API.

            if (!Array.isArray(data)) {

                throw new Error(
                    "La respuesta de pedidos no es válida."
                );
            }

            setOrders(data);

            setCurrentTime(Date.now());

        } catch (error: unknown) {

            console.error(
                "Error cargando pedidos:",
                error
            );

            const message =
                error instanceof Error
                    ? error.message
                    : "Error al cargar los pedidos.";

            setLoadError(message);

            toast.error(message);

        } finally {

            setLoading(false);
        }
    };

    // ==========================================
    // 2. ACTUALIZAR ESTADO DEL PEDIDO
    // ==========================================

    const updateOrderStatus = async (
        orderId: number,
        newStatus: string
    ) => {

        if (operationInProgress.current) return;

        // Confirmar antes de cancelar.

        if (newStatus === "CANCELLED") {

            const confirmed = window.confirm(
                `¿Estás seguro de cancelar el pedido #${orderId}?`
            );

            if (!confirmed) return;
        }

        operationInProgress.current = true;

        setUpdatingOrder(orderId);

        try {

            const token =
                localStorage.getItem("token");

            if (!token) {

                toast.error("Debes iniciar sesión.");

                return;
            }

            const res = await fetch(
                `/api/admin/orders/${orderId}`,
                {
                    method: "PUT",

                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`,
                    },

                    body: JSON.stringify({
                        status: newStatus,
                    }),
                }
            );

            const data = await res.json();

            if (!res.ok) {

                toast.error(
                    data.message ||
                    "Error al actualizar el pedido."
                );

                await loadOrders();

                return;
            }

            toast.success(
                "Estado del pedido actualizado."
            );

            // Cerrar la tarjeta si el pedido
            // fue cancelado correctamente.

            if (newStatus === "CANCELLED") {

                setExpandedOrderId((previous) =>
                    previous === orderId
                        ? null
                        : previous
                );
            }

            // Recargar información real.

            await loadOrders();

        } catch (error) {

            console.error(error);

            toast.error(
                "No se pudo confirmar la actualización."
            );

            await loadOrders();

        } finally {

            operationInProgress.current = false;

            setUpdatingOrder(null);
        }
    };

    // ==========================================
    // 3. GESTIONAR RESERVAS
    // ==========================================

    const updateReservation = async (
        orderId: number,
        action: ReservationAction,
        extensionMinutes?: ExtensionMinutes
    ) => {

        if (operationInProgress.current) return;

        // ======================================
        // CONFIRMAR FINALIZACIÓN DE REVISIÓN
        // ======================================

        if (action === "END_REVIEW") {

            const confirmed = window.confirm(
                "¿Deseas finalizar la revisión? " +
                "Si la reserva está vencida y el pago " +
                "no está confirmado, el pedido podrá " +
                "cancelarse automáticamente."
            );

            if (!confirmed) return;
        }

        // ======================================
        // VALIDAR EXTENSIÓN
        // ======================================

        if (action === "EXTEND_RESERVATION") {

            if (
                extensionMinutes === undefined ||
                !EXTENSION_OPTIONS.includes(
                    extensionMinutes
                )
            ) {

                toast.error(
                    "Selecciona una extensión válida."
                );

                return;
            }

            const order = orders.find(
                (item) => item.id === orderId
            );

            if (!order || !order.expiresAt) {

                toast.error(
                    "El pedido no tiene una reserva válida."
                );

                return;
            }

            const hasPaid =
                (order.payment || []).some(
                    (payment) =>
                        payment.status === "PAID"
                );

            const hasPendingPayment =
                (order.payment || []).some(
                    (payment) =>
                        payment.status === "PENDING"
                );

            if (
                order.status !== "PENDING" ||
                hasPaid ||
                !hasPendingPayment ||
                order.expiredAt !== null
            ) {

                toast.error(
                    "Este pedido no permite extensiones."
                );

                return;
            }

            const expirationTime =
                new Date(order.expiresAt).getTime();

            if (!Number.isFinite(expirationTime)) {

                toast.error(
                    "La fecha de vencimiento no es válida."
                );

                return;
            }

            const now = Date.now();

            const remainingTime = Math.max(
                0,
                expirationTime - now
            );

            const newRemainingTime =
                remainingTime +
                extensionMinutes * MINUTE_MS;

            // Validar límite de 120 minutos.

            if (
                newRemainingTime >
                MAX_RESERVATION_MINUTES * MINUTE_MS
            ) {

                toast.error(
                    "La reserva no puede superar los " +
                    `${MAX_RESERVATION_MINUTES} minutos.`
                );

                return;
            }

            const confirmed = window.confirm(
                `¿Deseas extender la reserva del pedido ` +
                `#${orderId} por ${extensionMinutes} minutos?`
            );

            if (!confirmed) return;
        }

        // ======================================
        // BLOQUEAR OPERACIONES SIMULTÁNEAS
        // ======================================

        operationInProgress.current = true;

        setUpdatingOrder(orderId);

        try {

            const token =
                localStorage.getItem("token");

            if (!token) {

                toast.error("Debes iniciar sesión.");

                return;
            }

            const body = {
                orderId,
                action,

                ...(action === "EXTEND_RESERVATION"
                    ? { extensionMinutes }
                    : {}),
            };

            const res = await fetch(
                "/api/admin/orders/reservation",
                {
                    method: "PUT",

                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`,
                    },

                    body: JSON.stringify(body),
                }
            );

            const data = await res.json();

            if (!res.ok) {

                toast.error(
                    data.message ||
                    "No se pudo gestionar la reserva."
                );

                await loadOrders();

                return;
            }

            toast.success(
                data.message ||
                "Reserva actualizada correctamente."
            );

            // Mantener la tarjeta desplegada
            // para visualizar los cambios.

            await loadOrders();

        } catch (error) {

            console.error(
                "Error gestionando reserva:",
                error
            );

            toast.error(
                "No se pudo confirmar la actualización."
            );

            await loadOrders();

        } finally {

            operationInProgress.current = false;

            setUpdatingOrder(null);
        }
    };

    // ==========================================
    // 4. OBTENER ESTADO DEL PAGO
    // ==========================================

    const getPaymentStatus = (order: Order) => {

        const payments = order.payment || [];

        const hasPaid = payments.some(
            (payment) => payment.status === "PAID"
        );

        const hasPending = payments.some(
            (payment) => payment.status === "PENDING"
        );

        if (hasPaid) {

            return {
                label: "PAGADO",
                className: "bg-green-100 text-green-700",
            };
        }

        if (order.status === "CANCELLED") {

            return {
                label: "PEDIDO CANCELADO",
                className: "bg-red-100 text-red-700",
            };
        }

        if (order.paymentUnderReview) {

            return {
                label: "EN REVISIÓN",
                className: "bg-amber-100 text-amber-700",
            };
        }

        if (hasPending) {

            return {
                label: "PENDIENTE",
                className: "bg-gray-100 text-gray-700",
            };
        }

        if (
            payments.length > 0 &&
            payments.every(
                (payment) =>
                    payment.status === "CANCELLED"
            )
        ) {

            return {
                label: "CANCELADO",
                className: "bg-red-100 text-red-700",
            };
        }

        return {
            label: payments.length === 0
                ? "SIN PAGO"
                : "NO CONFIRMADO",

            className: "bg-gray-100 text-gray-500",
        };
    };

    // ==========================================
    // 5. OBTENER ESTADO DE LA RESERVA
    // ==========================================

    const getReservationStatus = (order: Order) => {

        const hasPaid = (order.payment || []).some(
            (payment) => payment.status === "PAID"
        );

        if (order.status === "CANCELLED") {

            return {
                label: order.expiredAt
                    ? "Cancelada por vencimiento"
                    : "Reserva cancelada",

                className: "text-red-600",
            };
        }

        if (hasPaid) {

            return {
                label: "Pago confirmado",
                className: "text-green-700",
            };
        }

        if (order.paymentUnderReview) {

            return {
                label: "Reserva protegida",
                className: "text-green-700",
            };
        }

        if (!order.expiresAt) {

            return {
                label: "Sin vencimiento",
                className: "text-gray-500",
            };
        }

        if (order.status !== "PENDING") {

            return {
                label: "Fuera del proceso de vencimiento",
                className: "text-gray-500",
            };
        }

        const expirationTime =
            new Date(order.expiresAt).getTime();

        if (expirationTime <= currentTime) {

            return {
                label: "Reserva vencida",
                className: "text-red-600",
            };
        }

        return {
            label: "Reserva vigente",
            className: "text-green-700",
        };
    };

    // ==========================================
    // 6. CARGAR PEDIDOS AL INICIAR
    // ==========================================

    useEffect(() => {

        void loadOrders();

    }, []);

    // ==========================================
    // 6.1 CONTADOR EN TIEMPO REAL
    // ==========================================

    useEffect(() => {

        const interval = window.setInterval(() => {

            setCurrentTime(Date.now());

        }, 1000);

        return () => {

            window.clearInterval(interval);
        };

    }, []);

    // ==========================================
    // 7. INTERFAZ ADMINISTRATIVA
    // ==========================================

    return (

        <AdminLayout>

            {/* ENCABEZADO */}

            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">

                <div>

                    <h1 className="text-2xl font-semibold sm:text-4xl">
                        Pedidos
                    </h1>

                    <p className="mt-2 text-gray-500">
                        Gestiona los pedidos realizados en la tienda
                    </p>

                </div>

                <button
                    type="button"
                    disabled={
                        loading ||
                        updatingOrder !== null
                    }
                    onClick={() => void loadOrders()}
                    className="w-full rounded-xl border bg-white px-5 py-3 text-sm sm:w-auto font-medium transition hover:bg-gray-100 disabled:opacity-50"
                >

                    {loading
                        ? "Actualizando..."
                        : "Actualizar pedidos"}

                </button>

            </div>

            {/* INFORMACIÓN SOBRE RESERVAS */}

            <div className="mb-6 rounded-2xl border border-gray-200 bg-gray-50 p-3 sm:p-5">

                <h2 className="font-semibold text-gray-900">
                    Gestión de reservas
                </h2>

                <p className="mt-2 text-sm leading-6 text-gray-600">

                    Los clientes tienen una reserva inicial
                    de 40 minutos. Despliega la tarjeta de
                    cada pedido para gestionar su reserva,
                    extender el tiempo o revisar su pago.

                </p>

                <p className="mt-1 text-xs leading-5 text-gray-500">

                    Extensiones disponibles: 15, 30 y 60 minutos.
                    Máximo de 120 minutos de tiempo futuro.

                </p>

            </div>

            {/* ERROR DE CARGA */}

            {loadError && (

                <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">

                    {loadError}

                    <p className="mt-1">

                        Actualiza los pedidos antes de
                        realizar nuevas modificaciones.

                    </p>

                </div>

            )}

            {/* TABLA DE PEDIDOS */}

            <div className="min-w-0 xl:overflow-hidden xl:rounded-2xl xl:border xl:bg-white">

                <div className="min-w-0 xl:overflow-x-auto">

                    <table className="block w-full xl:table xl:min-w-[1100px]" role="table">

                        {/* ENCABEZADOS */}

                        <thead className="hidden border-b bg-gray-50 xl:table-header-group">

                            <tr className="text-left">

                                <th className="px-5 py-4">
                                    Pedido
                                </th>

                                <th className="px-5 py-4">
                                    Cliente
                                </th>

                                <th className="px-5 py-4">
                                    Total
                                </th>

                                <th className="px-5 py-4">
                                    Estado
                                </th>

                                <th className="px-5 py-4">
                                    Pago
                                </th>

                                <th className="px-5 py-4">
                                    Reserva
                                </th>

                                <th className="px-5 py-4">
                                    Fecha
                                </th>

                            </tr>

                        </thead>

                        <tbody className="block space-y-4 xl:table-row-group xl:space-y-0" role="rowgroup">

                            {/* CARGANDO */}

                            {loading && orders.length === 0 && (

                                <tr role="row">

                                    <td
                                        colSpan={7}
                                        className="block rounded-xl bg-white p-5 text-center text-gray-500 xl:table-cell xl:p-12" role="cell"
                                    >

                                        Cargando pedidos...

                                    </td>

                                </tr>

                            )}

                            {/* SIN PEDIDOS */}

                            {!loading &&
                                !loadError &&
                                orders.length === 0 && (

                                <tr role="row">

                                    <td
                                        colSpan={7}
                                        className="block rounded-xl bg-white p-5 text-center text-gray-500 xl:table-cell xl:p-12" role="cell"
                                    >

                                        No hay pedidos registrados.

                                    </td>

                                </tr>

                            )}

                            {/* LISTADO DE PEDIDOS */}

                            {orders.map((order) => {

                                const paymentStatus =
                                    getPaymentStatus(order);

                                const reservationStatus =
                                    getReservationStatus(order);

                                const hasPaid =
                                    (order.payment || []).some(
                                        (payment) =>
                                            payment.status === "PAID"
                                    );

                                const hasPendingPayment =
                                    (order.payment || []).some(
                                        (payment) =>
                                            payment.status === "PENDING"
                                    );

                                const isUpdating =
                                    updatingOrder === order.id;

                                const controlsDisabled =
                                    loading ||
                                    Boolean(loadError) ||
                                    updatingOrder !== null;

                                // ==================================
                                // ESTADO DEL ACCORDION
                                // ==================================

                                const isExpanded =
                                    expandedOrderId === order.id;

                                // ==================================
                                // PERMISOS DE REVISIÓN
                                // ==================================

                                const canStartReview =
                                    order.status === "PENDING" &&
                                    Boolean(order.expiresAt) &&
                                    !order.paymentUnderReview &&
                                    !hasPaid &&
                                    hasPendingPayment;

                                const canEndReview =
                                    order.status !== "CANCELLED" &&
                                    order.paymentUnderReview;

                                // ==================================
                                // PERMISOS DE EXTENSIÓN
                                // ==================================

                                const canExtendReservation =
                                    order.status === "PENDING" &&
                                    Boolean(order.expiresAt) &&
                                    order.expiredAt === null &&
                                    !hasPaid &&
                                    hasPendingPayment;

                                // Mostrar contador solamente
                                // en reservas pendientes.

                                const showCountdown =
                                    order.status === "PENDING" &&
                                    Boolean(order.expiresAt) &&
                                    !hasPaid;

                                // Mostrar desplegable cuando
                                // existan acciones disponibles.

                                const hasReservationControls =
                                    canExtendReservation ||
                                    canStartReview ||
                                    canEndReview;

                                // ==================================
                                // CÁLCULOS DE TIEMPO
                                // ==================================

                                const selectedMinutes =
                                    extensionSelections[order.id] ?? 15;

                                const remainingTime =
                                    getRemainingTime(
                                        order.expiresAt
                                    );

                                const projectedRemainingTime =
                                    remainingTime +
                                    selectedMinutes * MINUTE_MS;

                                const exceedsLimit =
                                    projectedRemainingTime >
                                    MAX_RESERVATION_MINUTES *
                                    MINUTE_MS;

                                const progressPercentage =
                                    Math.min(
                                        100,
                                        Math.max(
                                            0,
                                            (
                                                remainingTime /
                                                (
                                                    MAX_RESERVATION_MINUTES *
                                                    MINUTE_MS
                                                )
                                            ) * 100
                                        )
                                    );

                                const isLowTime =
                                    remainingTime <=
                                    5 * MINUTE_MS;

                                return (

                                    <tr
                                        key={order.id}
                                        role="row"
                                        className={`block min-w-0 rounded-2xl border bg-white p-3 align-top transition-colors duration-200 sm:p-4 xl:table-row xl:rounded-none xl:border-0 xl:border-b xl:p-0 xl:last:border-b-0 ${
                                            isExpanded &&
                                            hasReservationControls
                                                ? "bg-gray-50/60"
                                                : "hover:bg-gray-50"
                                        }`}
                                    >

                                        {/* ID DEL PEDIDO */}

                                        <td role="cell" className="block min-w-0 border-b border-gray-100 py-3 [overflow-wrap:anywhere] xl:table-cell xl:border-0 xl:px-5 xl:py-4  font-medium">
                                            <span className="mb-1 block text-xs font-medium text-gray-500 xl:hidden">Pedido</span>

                                            #{order.id}

                                        </td>

                                        {/* CLIENTE */}

                                        <td role="cell" className="block min-w-0 border-b border-gray-100 py-3 [overflow-wrap:anywhere] xl:table-cell xl:border-0 xl:px-5 xl:py-4  ">
                                            <span className="mb-1 block text-xs font-medium text-gray-500 xl:hidden">Cliente</span>

                                            <p className="font-medium">

                                                {order.user?.name ||
                                                    "Cliente"}

                                            </p>

                                            <p className="mt-1 text-xs text-gray-500">

                                                {order.user?.email}

                                            </p>

                                        </td>

                                        {/* TOTAL */}

                                        <td role="cell" className="block min-w-0 border-b border-gray-100 py-3 [overflow-wrap:anywhere] xl:table-cell xl:border-0 xl:px-5 xl:py-4  font-medium">
                                            <span className="mb-1 block text-xs font-medium text-gray-500 xl:hidden">Total</span>

                                            {formatCOP(
                                                order.totalAmount
                                            )}

                                        </td>

                                        {/* ESTADO DEL PEDIDO */}

                                        <td role="cell" className="block min-w-0 border-b border-gray-100 py-3 [overflow-wrap:anywhere] xl:table-cell xl:border-0 xl:px-5 xl:py-4  ">
                                            <span className="mb-1 block text-xs font-medium text-gray-500 xl:hidden">Estado del pedido</span>

                                            <select
                                                value={order.status}
                                                disabled={
                                                    controlsDisabled ||
                                                    order.status === "CANCELLED"
                                                }
                                                onChange={(e) =>
                                                    void updateOrderStatus(
                                                        order.id,
                                                        e.target.value
                                                    )
                                                }
                                                aria-label={`Estado del pedido ${order.id}`}
                                                className="min-h-[44px] w-full rounded-lg border bg-white px-3 py-2 text-sm xl:w-auto outline-none focus:ring-2 focus:ring-black disabled:opacity-50"
                                            >

                                                <option value="PENDING">
                                                    PENDIENTE
                                                </option>

                                                <option value="PREPARING">
                                                    EN PREPARACIÓN
                                                </option>

                                                <option value="SHIPPED">
                                                    ENVIADO
                                                </option>

                                                <option value="DELIVERED">
                                                    ENTREGADO
                                                </option>

                                                <option value="CANCELLED">
                                                    CANCELADO
                                                </option>

                                            </select>

                                        </td>

                                        {/* ESTADO DEL PAGO */}

                                        <td role="cell" className="block min-w-0 border-b border-gray-100 py-3 [overflow-wrap:anywhere] xl:table-cell xl:border-0 xl:px-5 xl:py-4  ">
                                            <span className="mb-1 block text-xs font-medium text-gray-500 xl:hidden">Pago</span>

                                            <span
                                                className={`inline-flex max-w-full rounded-full px-3 py-1.5 text-xs font-semibold ${paymentStatus.className}`}
                                            >

                                                {paymentStatus.label}

                                            </span>

                                        </td>

                                        {/* ================================= */}
                                        {/* NUEVA TARJETA COMPACTA DE RESERVA */}
                                        {/* ================================= */}

                                        <td role="cell" className="block min-w-0 border-b border-gray-100 py-3 [overflow-wrap:anywhere] xl:table-cell xl:border-0 xl:px-5 xl:py-4 xl:min-w-[260px] ">
                                            <span className="mb-1 block text-xs font-medium text-gray-500 xl:hidden">Reserva</span>

                                            {hasReservationControls ? (

                                                <div
                                                    className={`overflow-hidden rounded-xl border bg-white transition-colors duration-300 ${
                                                        isExpanded
                                                            ? "border-gray-300 shadow-sm"
                                                            : "border-gray-200"
                                                    }`}
                                                >

                                                    {/* ====================== */}
                                                    {/* CABECERA DEL ACCORDION */}
                                                    {/* ====================== */}

                                                    <button
                                                        type="button"
                                                        aria-expanded={isExpanded}
                                                        aria-controls={`reservation-panel-${order.id}`}
                                                        onClick={() =>
                                                            toggleReservation(
                                                                order.id
                                                            )
                                                        }
                                                        className="flex w-full items-center justify-between gap-2 px-3 py-3 text-left transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black"
                                                    >

                                                        <div className="min-w-0">

                                                            {/* ESTADO COMPACTO */}

                                                            <div className="flex items-center gap-2">

                                                                <span
                                                                    className={`h-2 w-2 shrink-0 rounded-full ${
                                                                        order.paymentUnderReview
                                                                            ? "bg-amber-500"
                                                                            : isLowTime
                                                                                ? "bg-red-500"
                                                                                : "bg-green-500"
                                                                    }`}
                                                                />

                                                                <span
                                                                    className={`text-[11px] font-medium ${
                                                                        order.paymentUnderReview
                                                                            ? "text-amber-700"
                                                                            : reservationStatus.className
                                                                    }`}
                                                                >

                                                                    {reservationStatus.label}

                                                                </span>

                                                            </div>

                                                            {/* CONTADOR VISIBLE */}

                                                            {showCountdown && (

                                                                <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">

                                                                    <span
                                                                        className={`text-lg font-semibold tabular-nums tracking-tight ${
                                                                            isLowTime
                                                                                ? "text-red-600"
                                                                                : "text-gray-900"
                                                                        }`}
                                                                    >

                                                                        {formatRemainingTime(
                                                                            remainingTime
                                                                        )}

                                                                    </span>

                                                                    <span className="text-[10px] text-gray-400">

                                                                        restante

                                                                    </span>

                                                                </div>

                                                            )}

                                                        </div>

                                                        {/* FLECHA ANIMADA */}

                                                        <svg
                                                            xmlns="http://www.w3.org/2000/svg"
                                                            viewBox="0 0 24 24"
                                                            fill="none"
                                                            stroke="currentColor"
                                                            strokeWidth="1.8"
                                                            strokeLinecap="round"
                                                            strokeLinejoin="round"
                                                            aria-hidden="true"
                                                            className={`h-4 w-4 shrink-0 text-gray-500 transition-transform duration-300 motion-reduce:transition-none ${
                                                                isExpanded
                                                                    ? "rotate-180"
                                                                    : "rotate-0"
                                                            }`}
                                                        >

                                                            <path d="m6 9 6 6 6-6" />

                                                        </svg>

                                                    </button>

                                                    {/* ====================== */}
                                                    {/* CONTENIDO DESPLEGABLE  */}
                                                    {/* ====================== */}

                                                    <div
                                                        id={`reservation-panel-${order.id}`}
                                                        aria-hidden={!isExpanded}
                                                        className={`grid transition-[grid-template-rows,opacity,visibility] duration-300 ease-in-out motion-reduce:transition-none ${
                                                            isExpanded
                                                                ? "visible grid-rows-[1fr] opacity-100"
                                                                : "invisible grid-rows-[0fr] opacity-0"
                                                        }`}
                                                    >

                                                        <div className="min-h-0 overflow-hidden">

                                                            <div className="space-y-4 border-t border-gray-100 p-3 sm:p-4">

                                                                {/* FECHA DE VENCIMIENTO */}

                                                                {order.expiresAt && (

                                                                    <div>

                                                                        <p className="text-[11px] font-medium uppercase tracking-wider text-gray-400">

                                                                            Vencimiento

                                                                        </p>

                                                                        <p className="mt-1 text-xs font-medium text-gray-700">

                                                                            {formatDate(
                                                                                order.expiresAt
                                                                            )}

                                                                        </p>

                                                                    </div>

                                                                )}

                                                                {/* BARRA DE PROGRESO */}

                                                                {showCountdown && (

                                                                    <div>

                                                                        <div className="flex flex-wrap items-center justify-between gap-2">

                                                                            <span className="text-xs text-gray-500">

                                                                                Tiempo restante

                                                                            </span>

                                                                            <span
                                                                                className={`text-xs font-semibold tabular-nums ${
                                                                                    isLowTime
                                                                                        ? "text-red-600"
                                                                                        : "text-green-700"
                                                                                }`}
                                                                            >

                                                                                {formatRemainingTime(
                                                                                    remainingTime
                                                                                )}

                                                                            </span>

                                                                        </div>

                                                                        <div
                                                                            role="progressbar"
                                                                            aria-label="Tiempo restante de la reserva"
                                                                            aria-valuemin={0}
                                                                            aria-valuemax={100}
                                                                            aria-valuenow={
                                                                                Math.round(
                                                                                    progressPercentage
                                                                                )
                                                                            }
                                                                            className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100"
                                                                        >

                                                                            <div
                                                                                className={`h-full rounded-full transition-all duration-500 ${
                                                                                    isLowTime
                                                                                        ? "bg-red-500"
                                                                                        : "bg-green-600"
                                                                                }`}
                                                                                style={{
                                                                                    width: `${progressPercentage}%`,
                                                                                }}
                                                                            />

                                                                        </div>

                                                                    </div>

                                                                )}

                                                                {/* PROTECCIÓN DE REVISIÓN */}

                                                                {order.paymentUnderReview &&
                                                                    !hasPaid &&
                                                                    order.status !== "CANCELLED" && (

                                                                    <div className="rounded-lg border border-amber-100 bg-amber-50 p-3">

                                                                        <p className="text-xs font-semibold text-amber-800">

                                                                            Pago en revisión

                                                                        </p>

                                                                        <p className="mt-1 text-[11px] leading-5 text-amber-700">

                                                                            Inventario protegido contra
                                                                            cancelaciones automáticas.

                                                                        </p>

                                                                    </div>

                                                                )}

                                                                {/* AVISO DE VENCIMIENTO */}

                                                                {showCountdown &&
                                                                    remainingTime === 0 && (

                                                                    <p className="text-xs leading-5 text-amber-700">

                                                                        {order.paymentUnderReview
                                                                            ? "El tiempo terminó, pero el inventario sigue protegido por la revisión."
                                                                            : "La reserva venció. Todavía puede extenderse si no ha sido cancelada."}

                                                                    </p>

                                                                )}

                                                                {/* ====================== */}
                                                                {/* EXTENSIÓN DE RESERVA   */}
                                                                {/* ====================== */}

                                                                {canExtendReservation && (

                                                                    <div className="space-y-3 border-t border-gray-100 pt-4">

                                                                        <p className="text-xs font-semibold text-gray-800">

                                                                            Extender reserva

                                                                        </p>

                                                                        {/* SELECTOR DE MINUTOS */}

                                                                        <div className="grid grid-cols-3 gap-1">

                                                                            {EXTENSION_OPTIONS.map(
                                                                                (minutes) => (

                                                                                    <button
                                                                                        key={minutes}
                                                                                        type="button"
                                                                                        disabled={
                                                                                            controlsDisabled ||
                                                                                            !isExpanded
                                                                                        }
                                                                                        aria-pressed={
                                                                                            selectedMinutes === minutes
                                                                                        }
                                                                                        onClick={() =>
                                                                                            setExtensionSelections(
                                                                                                (previous) => ({
                                                                                                    ...previous,
                                                                                                    [order.id]: minutes,
                                                                                                })
                                                                                            )
                                                                                        }
                                                                                        className={`min-h-[44px] rounded-lg border px-1 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                                                                                            selectedMinutes === minutes
                                                                                                ? "border-black bg-black text-white"
                                                                                                : "border-gray-200 bg-white text-gray-700 hover:bg-gray-100"
                                                                                        }`}
                                                                                    >

                                                                                        +{minutes} min

                                                                                    </button>

                                                                                )
                                                                            )}

                                                                        </div>

                                                                        {/* NUEVO TIEMPO */}

                                                                        <div className="flex flex-wrap items-center justify-between gap-2">

                                                                            <span className="text-xs text-gray-500">

                                                                                Nuevo tiempo:

                                                                            </span>

                                                                            <span
                                                                                className={`text-xs font-semibold tabular-nums ${
                                                                                    exceedsLimit
                                                                                        ? "text-red-600"
                                                                                        : "text-green-700"
                                                                                }`}
                                                                            >

                                                                                {formatRemainingTime(
                                                                                    projectedRemainingTime
                                                                                )}

                                                                            </span>

                                                                        </div>

                                                                        {/* LÍMITE DE EXTENSIÓN */}

                                                                        {exceedsLimit && (

                                                                            <p className="text-xs leading-5 text-red-600">

                                                                                La extensión supera
                                                                                el límite de 120
                                                                                minutos.

                                                                            </p>

                                                                        )}

                                                                        {/* BOTÓN EXTENDER */}

                                                                        <button
                                                                            type="button"
                                                                            disabled={
                                                                                controlsDisabled ||
                                                                                exceedsLimit ||
                                                                                !isExpanded
                                                                            }
                                                                            onClick={() =>
                                                                                void updateReservation(
                                                                                    order.id,
                                                                                    "EXTEND_RESERVATION",
                                                                                    selectedMinutes
                                                                                )
                                                                            }
                                                                            className="min-h-[44px] w-full rounded-lg border border-gray-900 bg-white px-3 py-2.5 text-xs font-semibold text-gray-900 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50"
                                                                        >

                                                                            {isUpdating
                                                                                ? "Actualizando..."
                                                                                : `Extender +${selectedMinutes} minutos`}

                                                                        </button>

                                                                    </div>

                                                                )}

                                                                {/* ====================== */}
                                                                {/* GESTIÓN DE REVISIÓN    */}
                                                                {/* ====================== */}

                                                                {(canStartReview ||
                                                                    canEndReview) && (

                                                                    <div className="border-t border-gray-100 pt-3">

                                                                        {/* INICIAR REVISIÓN */}

                                                                        {canStartReview && (

                                                                            <button
                                                                                type="button"
                                                                                disabled={
                                                                                    controlsDisabled ||
                                                                                    !isExpanded
                                                                                }
                                                                                onClick={() =>
                                                                                    void updateReservation(
                                                                                        order.id,
                                                                                        "START_REVIEW"
                                                                                    )
                                                                                }
                                                                                className="min-h-[44px] w-full rounded-lg bg-black px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-gray-800 disabled:opacity-50"
                                                                            >

                                                                                {isUpdating
                                                                                    ? "Actualizando..."
                                                                                    : "Marcar pago en revisión"}

                                                                            </button>

                                                                        )}

                                                                        {/* FINALIZAR REVISIÓN */}

                                                                        {canEndReview && (

                                                                            <button
                                                                                type="button"
                                                                                disabled={
                                                                                    controlsDisabled ||
                                                                                    !isExpanded
                                                                                }
                                                                                onClick={() =>
                                                                                    void updateReservation(
                                                                                        order.id,
                                                                                        "END_REVIEW"
                                                                                    )
                                                                                }
                                                                                className="min-h-[44px] w-full rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
                                                                            >

                                                                                {isUpdating
                                                                                    ? "Actualizando..."
                                                                                    : "Finalizar revisión"}

                                                                            </button>

                                                                        )}

                                                                    </div>

                                                                )}

                                                            </div>

                                                        </div>

                                                    </div>

                                                </div>

                                            ) : (

                                                /* ====================== */
                                                /* RESERVA SIN ACCIONES   */
                                                /* ====================== */

                                                <div className="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3">

                                                    <p
                                                        className={`text-xs font-semibold ${reservationStatus.className}`}
                                                    >

                                                        {reservationStatus.label}

                                                    </p>

                                                    {showCountdown && (

                                                        <p
                                                            className={`mt-1 text-lg font-semibold tabular-nums ${
                                                                isLowTime
                                                                    ? "text-red-600"
                                                                    : "text-gray-900"
                                                            }`}
                                                        >

                                                            {formatRemainingTime(
                                                                remainingTime
                                                            )}

                                                        </p>

                                                    )}

                                                    {order.expiredAt && (

                                                        <p className="mt-1 text-[11px] text-gray-500">

                                                            {formatDate(
                                                                order.expiredAt
                                                            )}

                                                        </p>

                                                    )}

                                                </div>

                                            )}

                                        </td>

                                        {/* FECHA DE CREACIÓN */}

                                        <td role="cell" className="block min-w-0 border-b border-gray-100 py-3 [overflow-wrap:anywhere] xl:table-cell xl:border-0 xl:px-5 xl:py-4   text-sm text-gray-500">
                                            <span className="mb-1 block text-xs font-medium text-gray-500 xl:hidden">Fecha de creación</span>

                                            {formatDate(
                                                order.createdAt
                                            )}

                                        </td>

                                    </tr>

                                );

                            })}

                        </tbody>

                    </table>

                </div>

            </div>

        </AdminLayout>

    );
}