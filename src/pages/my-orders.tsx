import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Navbar from "../components/Navbar";
import toast from "react-hot-toast";

import ReservationCountdown, {
    getReservationStatus,
    canContinueReservationPayment,
} from "../components/ReservationCountdown";

// ==========================================
// TIPOS DE DATOS
// ==========================================

interface OrderPayment {
    id: number;
    provider: string;
    status: string;
    amount: number;
    reference: string | null;
    createdAt: string;
}

interface OrderItem {
    id: number;
    quantity: number;
    unitPrice: number;
    size: string | null;
    color: string | null;

    product: {
        id: number;
        name: string;
        imageUrl: string | null;
    };
}

interface Order {
    id: number;
    subtotal: number;
    discountAmount: number;
    promoCode: string | null;
    totalAmount: number;
    status: string;
    createdAt: string;

    // Información de la reserva.

    expiresAt: string | null;
    expiredAt: string | null;
    paymentUnderReview: boolean;

    orderItems: OrderItem[];
    payment: OrderPayment[];
}

// ==========================================
// PÁGINA MIS PEDIDOS
// ==========================================

export default function MyOrdersPage() {

    const [orders, setOrders] = useState<Order[]>([]);

    const [loading, setLoading] = useState(true);

    const [error, setError] = useState("");

    const [storeWhatsapp, setStoreWhatsapp] = useState("");

    const [loadingWhatsapp, setLoadingWhatsapp] = useState(true);

    // Hora actual para actualizar las validaciones
    // de todos los pedidos cada segundo.

    const [currentTime, setCurrentTime] =
        useState<number | null>(null);

    // Identificar qué pedido estamos verificando.

    const [verifyingOrderId, setVerifyingOrderId] =
        useState<number | null>(null);

    // Evitar múltiples solicitudes simultáneas.

    const whatsappInProgress = useRef(false);

    // ==========================================
    // FORMATEAR PRECIOS
    // ==========================================

    const formatPrice = (amount: number) => {

        return new Intl.NumberFormat("es-CO", {
            style: "currency",
            currency: "COP",
            maximumFractionDigits: 0,
        }).format(amount);
    };

    // ==========================================
    // TRADUCIR ESTADOS DE PEDIDOS
    // ==========================================

    const getOrderStatus = (status: string) => {

        const statuses: Record<string, string> = {
            PENDING: "Pendiente",
            PREPARING: "En preparación",
            SHIPPED: "Enviado",
            DELIVERED: "Entregado",
            CANCELLED: "Cancelado",
        };

        return statuses[status] || status;
    };

    // ==========================================
    // TRADUCIR ESTADOS DE PAGOS
    // ==========================================

    const getPaymentStatus = (status: string) => {

        const statuses: Record<string, string> = {
            PENDING: "Pendiente",
            PAID: "Pagado",
            CANCELLED: "Cancelado",
            UNDER_REVIEW: "En revisión",
        };

        return statuses[status] || status;
    };

    // ==========================================
    // COLORES DE ESTADOS DE PEDIDOS
    // ==========================================

    const getOrderStatusColor = (status: string) => {

        const colors: Record<string, string> = {
            PENDING: "bg-yellow-100 text-yellow-800",
            PREPARING: "bg-blue-100 text-blue-800",
            SHIPPED: "bg-indigo-100 text-indigo-800",
            DELIVERED: "bg-green-100 text-green-800",
            CANCELLED: "bg-red-100 text-red-800",
        };

        return colors[status] || "bg-gray-100 text-gray-700";
    };

    // ==========================================
    // COLORES DE ESTADOS DE PAGOS
    // ==========================================

    const getPaymentStatusColor = (status: string) => {

        const colors: Record<string, string> = {
            PENDING: "bg-yellow-100 text-yellow-800",
            PAID: "bg-green-100 text-green-800",
            CANCELLED: "bg-red-100 text-red-800",
            UNDER_REVIEW: "bg-amber-100 text-amber-800",
        };

        return colors[status] || "bg-gray-100 text-gray-700";
    };

    // ==========================================
    // CONSULTAR PEDIDOS DEL CLIENTE
    // ==========================================

    const loadOrders = async () => {

        setLoading(true);

        setError("");

        try {

            const token = localStorage.getItem("token");

            if (!token) {

                setOrders([]);

                setError(
                    "Debes iniciar sesión para consultar tus pedidos."
                );

                return;
            }

            const res = await fetch("/api/orders", {

                method: "GET",

                headers: {
                    Authorization: `Bearer ${token}`,
                },

                cache: "no-store",
            });

            const data = await res.json();

            // Evitar mostrar pedidos de una sesión
            // que haya cambiado durante la solicitud.

            if (localStorage.getItem("token") !== token) {
                return;
            }

            if (!res.ok) {

                setError(
                    data.message ||
                    "No se pudieron cargar tus pedidos."
                );

                return;
            }

            if (!Array.isArray(data)) {

                throw new Error(
                    "La respuesta de pedidos no es válida."
                );
            }

            setOrders(data);

            setCurrentTime(Date.now());

        } catch (error) {

            console.error(
                "Error al consultar pedidos:",
                error
            );

            setError(
                "Ocurrió un error al cargar tus pedidos."
            );

        } finally {

            setLoading(false);
        }
    };

    // ==========================================
    // CARGAR PEDIDOS AL INICIAR
    // ==========================================

    useEffect(() => {

        void loadOrders();

    }, []);

    // ==========================================
    // ACTUALIZAR TIEMPO DE RESERVAS
    // ==========================================

    useEffect(() => {

        setCurrentTime(Date.now());

        const interval = window.setInterval(() => {

            setCurrentTime(Date.now());

        }, 1000);

        // Limpiar el intervalo al salir de la página.

        return () => {

            window.clearInterval(interval);
        };

    }, []);

    // ==========================================
    // CARGAR WHATSAPP OFICIAL DE LA TIENDA
    // ==========================================

    useEffect(() => {

        let cancelled = false;

        const loadWhatsapp = async () => {

            try {

                const res = await fetch(
                    "/api/store/settings",
                    {
                        cache: "no-store",
                    }
                );

                if (!res.ok) {

                    throw new Error(
                        "No se pudo cargar WhatsApp"
                    );
                }

                const data = await res.json();

                if (!cancelled) {

                    setStoreWhatsapp(
                        data.whatsapp || ""
                    );
                }

            } catch (error) {

                console.error(
                    "Error consultando WhatsApp:",
                    error
                );

            } finally {

                if (!cancelled) {

                    setLoadingWhatsapp(false);
                }
            }
        };

        void loadWhatsapp();

        return () => {

            cancelled = true;
        };

    }, []);

    // ==========================================
    // NORMALIZAR NÚMERO DE WHATSAPP
    // ==========================================

    const digits = storeWhatsapp.replace(/\D/g, "");

    // Agregar el indicativo colombiano cuando
    // el administrador registre solo 10 dígitos.

    const whatsappNumber =
        digits.length === 10
            ? `57${digits}`
            : digits;

    const whatsappReady =
        !loadingWhatsapp &&
        /^57[0-9]{10}$/.test(whatsappNumber);

    // ==========================================
    // CONSTRUIR MENSAJE DEL PEDIDO
    // ==========================================

    const buildWhatsappUrl = (order: Order) => {

        const productLines = order.orderItems.flatMap(
            (item, index) => [

                `${index + 1}. ${item.product.name}`,

                `   Talla: ${item.size || "No especificada"}`,

                `   Color: ${item.color || "No especificado"}`,

                `   Cantidad: ${item.quantity}`,

                `   Precio: ${formatPrice(
                    item.unitPrice * item.quantity
                )}`,

                "",
            ]
        );

        const messageText = [

            "🛍️ CONTINUAR PEDIDO - MARTHA STORE",

            "━━━━━━━━━━━━━━━━━━",

            `🧾 Número de pedido: #${order.id}`,

            "",

            "📦 DETALLE DE MI PEDIDO",

            ...productLines,

            "━━━━━━━━━━━━━━━━━━",

            `💰 Subtotal: ${formatPrice(order.subtotal)}`,

            `🎁 Descuento: -${formatPrice(order.discountAmount)}`,

            ...(order.promoCode

                ? [`🏷️ Código aplicado: ${order.promoCode}`]

                : []),

            `✅ TOTAL: ${formatPrice(order.totalAmount)}`,

            "━━━━━━━━━━━━━━━━━━",

            "",

            "Hola 👋",

            `Quisiera continuar con mi pedido #${order.id}.`,

            "¿Podrían ayudarme con el proceso de pago?",

            "",

            "¡Gracias! 😊",

        ].join("\n");

        return (
            `https://wa.me/${whatsappNumber}` +
            `?text=${encodeURIComponent(messageText)}`
        );
    };

    // ==========================================
    // CONTINUAR PEDIDO EXISTENTE POR WHATSAPP
    // ==========================================

    const continueOrderWhatsapp = async (order: Order) => {

        // Evitar múltiples solicitudes.

        if (whatsappInProgress.current) return;

        if (!whatsappReady) {

            toast.error(
                "El WhatsApp de la tienda no está disponible."
            );

            return;
        }

        const token = localStorage.getItem("token");

        if (!token) {

            toast.error(
                "Debes iniciar sesión para continuar."
            );

            return;
        }

        whatsappInProgress.current = true;

        setVerifyingOrderId(order.id);

        try {

            // Consultar nuevamente los pedidos
            // antes de abrir WhatsApp.

            const res = await fetch("/api/orders", {

                method: "GET",

                headers: {
                    Authorization: `Bearer ${token}`,
                },

                cache: "no-store",
            });

            if (!res.ok) {

                throw new Error(
                    "No se pudo verificar el pedido."
                );
            }

            const data: Order[] = await res.json();

            if (
                localStorage.getItem("token") !== token
            ) {
                return;
            }

            if (!Array.isArray(data)) {

                throw new Error(
                    "Respuesta de pedidos inválida."
                );
            }

            // Buscar el pedido seleccionado
            // utilizando los datos actualizados.

            const updatedOrder = data.find(

                (item) => item.id === order.id
            );

            // Actualizar el listado completo.

            setOrders(data);

            setCurrentTime(Date.now());

            if (!updatedOrder) {

                toast.error(
                    "No encontramos este pedido."
                );

                return;
            }

            // Verificar el estado del pago
            // y el tiempo restante de la reserva.

            if (
                !canContinueReservationPayment(
                    updatedOrder
                )
            ) {

                toast.error(
                    "Este pedido ya no está disponible " +
                    "para realizar un nuevo pago."
                );

                return;
            }

            // Abrir WhatsApp utilizando únicamente
            // los datos actualizados del servidor.

            window.location.href =
                buildWhatsappUrl(updatedOrder);

        } catch (error) {

            console.error(
                "Error verificando el pedido:",
                error
            );

            toast.error(
                "No pudimos verificar tu pedido. " +
                "Intenta nuevamente."
            );

        } finally {

            whatsappInProgress.current = false;

            setVerifyingOrderId(null);
        }
    };

    // ==========================================
    // CONTACTAR CON LA TIENDA
    // ==========================================

    const contactStoreAboutOrder = (order: Order) => {

        if (!whatsappReady) {

            toast.error(
                "El contacto de la tienda no está disponible."
            );

            return;
        }

        if (!localStorage.getItem("token")) {

            toast.error(
                "Debes iniciar sesión para continuar."
            );

            return;
        }

        // Este mensaje no solicita realizar
        // una nueva transferencia.

        const messageText = [

            "Hola 👋 Martha Store.",

            "",

            `Quisiera consultar el estado de mi pedido #${order.id}.`,

            "",

            "¿Podrían ayudarme a verificar su estado " +
            "y la disponibilidad de los productos?",

            "",

            "¡Gracias!",

        ].join("\n");

        const whatsappUrl =
            `https://wa.me/${whatsappNumber}` +
            `?text=${encodeURIComponent(messageText)}`;

        window.location.href = whatsappUrl;
    };

    // ==========================================
    // INTERFAZ VISUAL
    // ==========================================

    return (

        <>

            <Navbar />

            <main className="min-h-screen bg-gray-50 px-4 py-10 md:px-8">

                <div className="mx-auto max-w-6xl">

                    {/* ENCABEZADO */}

                    <div className="mb-10">

                        <Link
                            href="/"
                            className="text-sm text-gray-500 hover:text-black transition"
                        >

                            ← Volver a productos

                        </Link>

                        <h1 className="mt-5 text-3xl font-semibold text-gray-900 md:text-4xl">

                            Mis pedidos

                        </h1>

                        <p className="mt-2 text-gray-500">

                            Consulta tus compras y el estado de tus pedidos.

                        </p>

                        {/* ACTUALIZAR PEDIDOS */}

                        {!loading && !error && orders.length > 0 && (

                            <button
                                type="button"
                                onClick={loadOrders}
                                disabled={verifyingOrderId !== null}
                                className="mt-4 inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-4 py-2 text-xs font-medium text-gray-600 transition hover:border-gray-400 hover:text-black disabled:opacity-50"
                            >

                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="1.8"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                >

                                    <path d="M20 11a8 8 0 1 0-2.3 5.7L21 13" />

                                    <path d="M21 20v-7h-7" />

                                </svg>

                                Actualizar pedidos

                            </button>

                        )}

                    </div>

                    {/* CARGANDO */}

                    {loading && (

                        <div className="rounded-2xl border bg-white p-10 text-center">

                            <p className="text-gray-500">

                                Cargando tus pedidos...

                            </p>

                        </div>

                    )}

                    {/* ERROR */}

                    {!loading && error && (

                        <div className="rounded-2xl border border-red-200 bg-white p-8 text-center">

                            <p className="text-red-600">

                                {error}

                            </p>

                            <div className="mt-5 flex flex-wrap justify-center gap-3">

                                <Link
                                    href="/login"
                                    className="rounded-lg bg-black px-6 py-3 text-sm text-white hover:bg-gray-800 transition"
                                >

                                    Iniciar sesión

                                </Link>

                                <button
                                    type="button"
                                    onClick={loadOrders}
                                    className="rounded-lg border border-gray-300 px-6 py-3 text-sm text-gray-700 transition hover:bg-gray-100"
                                >

                                    Intentar nuevamente

                                </button>

                            </div>

                        </div>

                    )}

                    {/* SIN PEDIDOS */}

                    {!loading && !error && orders.length === 0 && (

                        <div className="rounded-2xl border bg-white px-6 py-16 text-center">

                            <div className="mb-4 text-5xl">

                                🛍️

                            </div>

                            <h2 className="text-xl font-semibold text-gray-900">

                                Todavía no tienes pedidos

                            </h2>

                            <p className="mt-2 text-gray-500">

                                Cuando realices tu primera compra, aparecerá aquí.

                            </p>

                            <Link
                                href="/"
                                className="mt-6 inline-block rounded-lg bg-black px-7 py-3 text-sm text-white hover:bg-gray-800 transition"
                            >

                                Explorar productos

                            </Link>

                        </div>

                    )}

                    {/* ========================================== */}
                    {/* LISTA DE PEDIDOS                           */}
                    {/* ========================================== */}

                    {!loading && !error && orders.length > 0 && (

                        <div className="space-y-6">

                            {orders.map((order) => {

                                // Ordenar los pagos sin modificar
                                // el arreglo original.

                                const sortedPayments = [
                                    ...(order.payment || [])
                                ].sort(

                                    (a, b) =>
                                        new Date(b.createdAt).getTime() -
                                        new Date(a.createdAt).getTime() ||
                                        b.id - a.id
                                );

                                const latestPayment =
                                    sortedPayments[0];

                                // Un pago confirmado tiene prioridad
                                // sobre otros intentos de pago.

                                const confirmedPayment =
                                    sortedPayments.find(

                                        (payment) =>
                                            payment.status === "PAID"
                                    );

                                const displayedPayment =
                                    confirmedPayment || latestPayment;

                                // Estado visual del pago.

                                const displayedPaymentStatus =
                                    order.status === "CANCELLED"

                                        ? "CANCELLED"

                                        : confirmedPayment

                                            ? "PAID"

                                            : order.paymentUnderReview

                                                ? "UNDER_REVIEW"

                                                : displayedPayment?.status;

                                // ==================================
                                // ESTADO ACTUAL DE LA RESERVA
                                // ==================================

                                const reservationStatus =
                                    currentTime !== null

                                        ? getReservationStatus(
                                            order,
                                            currentTime
                                        )

                                        : null;

                                const canContinue =
                                    currentTime !== null &&
                                    canContinueReservationPayment(
                                        order,
                                        currentTime
                                    );

                                const canContactStore =
                                    reservationStatus === "EXPIRED" ||
                                    reservationStatus === "CANCELLED" ||
                                    reservationStatus === "UNDER_REVIEW" ||
                                    reservationStatus === "UNAVAILABLE";

                                const isVerifying =
                                    verifyingOrderId === order.id;

                                return (

                                    <section
                                        key={order.id}
                                        className="overflow-hidden rounded-2xl border bg-white shadow-sm"
                                    >

                                        {/* ================================== */}
                                        {/* INFORMACIÓN PRINCIPAL DEL PEDIDO   */}
                                        {/* ================================== */}

                                        <div className="flex flex-col gap-5 border-b p-5 md:flex-row md:items-center md:justify-between md:p-6">

                                            <div>

                                                <p className="text-xs uppercase tracking-wider text-gray-400">

                                                    Número de pedido

                                                </p>

                                                <h2 className="mt-1 text-xl font-semibold">

                                                    #{order.id}

                                                </h2>

                                                <p className="mt-2 text-sm text-gray-500">

                                                    {new Date(order.createdAt).toLocaleDateString(
                                                        "es-CO",
                                                        {
                                                            day: "numeric",
                                                            month: "long",
                                                            year: "numeric",
                                                            timeZone: "America/Bogota",
                                                        }
                                                    )}

                                                </p>

                                            </div>

                                            <div className="flex flex-wrap gap-3">

                                                {/* ESTADO DEL PEDIDO */}

                                                <div>

                                                    <p className="mb-2 text-xs text-gray-400">

                                                        Estado del pedido

                                                    </p>

                                                    <span
                                                        className={`rounded-full px-3 py-1.5 text-xs font-medium ${getOrderStatusColor(
                                                            order.status
                                                        )}`}
                                                    >

                                                        {getOrderStatus(order.status)}

                                                    </span>

                                                </div>

                                                {/* ESTADO DEL PAGO */}

                                                <div>

                                                    <p className="mb-2 text-xs text-gray-400">

                                                        Estado del pago

                                                    </p>

                                                    {displayedPaymentStatus ? (

                                                        <span
                                                            className={`rounded-full px-3 py-1.5 text-xs font-medium ${getPaymentStatusColor(
                                                                displayedPaymentStatus
                                                            )}`}
                                                        >

                                                            {getPaymentStatus(
                                                                displayedPaymentStatus
                                                            )}

                                                        </span>

                                                    ) : (

                                                        <span className="rounded-full bg-gray-100 px-3 py-1.5 text-xs text-gray-600">

                                                            Sin registro

                                                        </span>

                                                    )}

                                                </div>

                                            </div>

                                        </div>

                                        {/* ================================== */}
                                        {/* CONTADOR DE RESERVA COMPACTO       */}
                                        {/* ================================== */}

                                        {reservationStatus !== "NO_RESERVATION" && (

                                            <div className="border-b border-gray-100 px-5 py-4 md:px-6">

                                                <ReservationCountdown
                                                    order={order}
                                                    compact
                                                />

                                            </div>

                                        )}

                                        {/* ================================== */}
                                        {/* PRODUCTOS DEL PEDIDO               */}
                                        {/* ================================== */}

                                        <div className="space-y-5 p-5 md:p-6">

                                            <h3 className="text-sm font-semibold text-gray-900">

                                                Productos comprados

                                            </h3>

                                            {order.orderItems.map((item) => (

                                                <div
                                                    key={item.id}
                                                    className="flex gap-4"
                                                >

                                                    {/* IMAGEN */}

                                                    <div className="h-24 w-20 flex-shrink-0 overflow-hidden rounded-lg bg-gray-100">

                                                        {item.product.imageUrl ? (

                                                            <img
                                                                src={item.product.imageUrl}
                                                                alt={item.product.name}
                                                                className="h-full w-full object-contain"
                                                            />

                                                        ) : (

                                                            <div className="flex h-full items-center justify-center text-2xl text-gray-400">

                                                                👕

                                                            </div>

                                                        )}

                                                    </div>

                                                    {/* INFORMACIÓN DEL PRODUCTO */}

                                                    <div className="flex min-w-0 flex-1 flex-col justify-center">

                                                        <h4 className="break-words font-medium text-gray-900">

                                                            {item.product.name}

                                                        </h4>

                                                        <p className="mt-1 text-sm text-gray-500">

                                                            Talla: {item.size || "No especificada"}

                                                        </p>

                                                        <p className="text-sm text-gray-500">

                                                            Color: {item.color || "No especificado"}

                                                        </p>

                                                        <p className="mt-1 text-sm text-gray-500">

                                                            Cantidad: {item.quantity}

                                                        </p>

                                                    </div>

                                                    {/* PRECIO */}

                                                    <div className="flex shrink-0 items-center text-sm font-medium text-gray-900">

                                                        {formatPrice(
                                                            item.unitPrice *
                                                            item.quantity
                                                        )}

                                                    </div>

                                                </div>

                                            ))}

                                        </div>

                                        {/* ================================== */}
                                        {/* RESUMEN ECONÓMICO                  */}
                                        {/* ================================== */}

                                        <div className="border-t bg-gray-50 p-5 md:p-6">

                                            <div className="ml-auto max-w-sm space-y-3">

                                                <div className="flex justify-between text-sm text-gray-600">

                                                    <span>

                                                        Subtotal

                                                    </span>

                                                    <span>

                                                        {formatPrice(order.subtotal)}

                                                    </span>

                                                </div>

                                                {order.discountAmount > 0 && (

                                                    <div className="flex justify-between text-sm text-green-700">

                                                        <span>

                                                            Descuento {order.promoCode
                                                                ? `(${order.promoCode})`
                                                                : ""}

                                                        </span>

                                                        <span>

                                                            -{formatPrice(order.discountAmount)}

                                                        </span>

                                                    </div>

                                                )}

                                                <div className="flex justify-between border-t pt-3 text-base font-semibold text-gray-900">

                                                    <span>

                                                        Total del pedido

                                                    </span>

                                                    <span>

                                                        {formatPrice(order.totalAmount)}

                                                    </span>

                                                </div>

                                                {displayedPayment && (

                                                    <p className="pt-1 text-right text-xs text-gray-400">

                                                        Referencia: {displayedPayment.reference ||
                                                            `Pago #${displayedPayment.id}`}

                                                    </p>

                                                )}

                                            </div>

                                        </div>

                                        {/* ================================== */}
                                        {/* CONTINUAR COMPRA POR WHATSAPP      */}
                                        {/* ================================== */}

                                        {canContinue && (

                                            <div className="border-t border-gray-100 bg-white p-5 md:p-6">

                                                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">

                                                    <div>

                                                        <h3 className="font-semibold text-gray-900">

                                                            ¿Aún no has terminado tu compra?

                                                        </h3>

                                                        <p className="mt-1 text-sm text-gray-500">

                                                            Continúa tu pedido por WhatsApp sin volver a comprar.

                                                        </p>

                                                    </div>

                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            continueOrderWhatsapp(order)
                                                        }
                                                        disabled={
                                                            !whatsappReady ||
                                                            verifyingOrderId !== null
                                                        }
                                                        className="rounded-xl bg-green-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
                                                    >

                                                        {isVerifying

                                                            ? "Verificando pedido..."

                                                            : loadingWhatsapp

                                                                ? "Cargando contacto..."

                                                                : "Continuar por WhatsApp"}

                                                    </button>

                                                </div>

                                            </div>

                                        )}

                                        {/* ================================== */}
                                        {/* CONTACTAR CON LA TIENDA            */}
                                        {/* ================================== */}

                                        {canContactStore && (

                                            <div className="border-t border-gray-100 bg-white p-5 md:p-6">

                                                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">

                                                    <div>

                                                        <h3 className="font-semibold text-gray-900">

                                                            ¿Necesitas ayuda con tu pedido?

                                                        </h3>

                                                        <p className="mt-1 text-sm leading-6 text-gray-500">

                                                            {reservationStatus === "EXPIRED"

                                                                ? "Consulta con nuestro equipo si necesitas más tiempo o ya realizaste el pago."

                                                                : reservationStatus === "UNDER_REVIEW"

                                                                    ? "Puedes consultar el estado de la revisión de tu pago."

                                                                    : "Comunícate con nuestro equipo para consultar el estado de tu pedido."}

                                                        </p>

                                                    </div>

                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            contactStoreAboutOrder(order)
                                                        }
                                                        disabled={
                                                            !whatsappReady ||
                                                            verifyingOrderId !== null
                                                        }
                                                        className="rounded-xl border border-green-600 bg-white px-6 py-3 text-sm font-semibold text-green-700 transition hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-50"
                                                    >

                                                        {loadingWhatsapp

                                                            ? "Cargando contacto..."

                                                            : "Contactar con la tienda"}

                                                    </button>

                                                </div>

                                            </div>

                                        )}

                                        {/* CONTACTO NO DISPONIBLE */}

                                        {(canContinue || canContactStore) &&
                                            !loadingWhatsapp &&
                                            !whatsappReady && (

                                            <div className="border-t border-gray-100 px-5 py-4 md:px-6">

                                                <p className="rounded-xl bg-yellow-50 p-3 text-xs leading-5 text-yellow-800">

                                                    El contacto de WhatsApp de la tienda
                                                    no está disponible temporalmente.
                                                    Intenta nuevamente más tarde.

                                                </p>

                                            </div>

                                        )}

                                    </section>

                                );

                            })}

                        </div>

                    )}

                </div>

            </main>

        </>
    );
}
