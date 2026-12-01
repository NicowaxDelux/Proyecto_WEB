import { useEffect, useRef,useState } from "react";
import useSmartPolling, { readServerTime } from "../hooks/useSmartPolling";
import Navbar from "../components/Navbar";
import BackButton from "../components/BackButton";
import toast from "react-hot-toast";
import { useCart } from "../context/CartContext";
import ReservationCountdown, { useReservationCountdown, canContinueReservationPayment } from "../components/ReservationCountdown";

// Estructura de los productos que devuelve /api/cart.

type CheckoutItem = {

    id: number;

    quantity: number;

    product: {

        id: number;

        name: string;

        price: number;

        imageUrl?: string | null;

    };

    variant: {

        id: number;

        size: string;

        color: string;

        stock: number;

    } | null;

};

type CreatedOrder = {

    id: number;

    status: string;

    // ==========================================

    // INFORMACIÓN DE LA RESERVA

    // ==========================================

    expiresAt: string | null;

    expiredAt: string | null;

    paymentUnderReview: boolean;

    // ==========================================

    // INFORMACIÓN DEL PAGO

    // ==========================================

    payment: {

        status: string;

    }[];

    subtotal: number;

    discountAmount: number;

    promoCode: string | null;

    totalAmount: number;

    // ==========================================

    // PRODUCTOS DEL PEDIDO

    // ==========================================

    orderItems: {

        quantity: number;

        unitPrice: number;

        size: string | null;

        color: string | null;

        product: {

            name: string;

        };

    }[];

};

export default function Checkout() {

    const [cartItems, setCartItems] = useState<CheckoutItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [creatingOrder, setCreatingOrder] = useState(false);
    const [error, setError] = useState("");

    // Número de WhatsApp configurado por el administrador

    const [storeWhatsapp, setStoreWhatsapp] = useState("");
    const [loadingWhatsapp, setLoadingWhatsapp] = useState(true);
    const { refreshCart } = useCart();
    const checkoutInProgress = useRef(false);
    const [createdOrder, setCreatedOrder] = useState<CreatedOrder | null>(null);

    // ==========================================

    // CONTROL DEL TIEMPO DE RESERVA

    // ==========================================

    // Invalida respuestas anteriores al iniciar una verificación manual.
    const requestVersion = useRef(0);
    const [pollScope, setPollScope] = useState<{ token: string; key: string } | null>(null);

    // Evitar múltiples solicitudes al verificar

    // el pedido antes de abrir WhatsApp.

    const [verifyingOrder, setVerifyingOrder] = useState(false);
    const whatsappInProgress = useRef(false);
    const [recovering, setRecovering] = useState(true);
    const [recoveryError, setRecoveryError] = useState(false);
    const [pendingAttempt, setPendingAttempt] = useState(false);

    // El identificador solo separa el almacenamiento local; el JWT se valida en el servidor.

    const storageKey = (token: string) => {

        const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");

        const userId = JSON.parse(atob(payload)).userId;

        return `martha_checkout_v2_${userId}`;

    };

    // Vincular el seguimiento al intento y a la sesión que crearon el pedido.
    const polling = useSmartPolling<CreatedOrder>({
        enabled: Boolean(createdOrder && pollScope && !recovering && !creatingOrder && !verifyingOrder && createdOrder.status !== "CANCELLED" && !createdOrder.payment.some(p => p.status === "PAID")),
        scopeKey: `${createdOrder?.id ?? "none"}:${pollScope?.key ?? "none"}`,
        intervalMs: 15000,
        fetcher: async (signal) => {
            const scope = pollScope;
            const version = requestVersion.current;
            const valid = () => Boolean(scope && localStorage.getItem("token") === scope.token && sessionStorage.getItem(storageKey(scope.token)) === scope.key && version === requestVersion.current && !whatsappInProgress.current && !signal.aborted);
            if (!scope || !valid()) throw new Error("La sesión o el intento cambió.");
            const res = await fetch(`/api/orders/checkout?checkoutKey=${encodeURIComponent(scope.key)}`, {
                signal, cache: "no-store", headers: { Authorization: `Bearer ${scope.token}` },
            });
            if (!res.ok) throw new Error("No se pudo actualizar el pedido.");
            const order: CreatedOrder = await res.json();
            if (!valid() || order.id !== createdOrder?.id) throw new Error("La consulta ya no corresponde al pedido actual.");
            return { data: order, serverTime: readServerTime(res) };
        },
        onSuccess: (order) => {
            if (!whatsappInProgress.current && pollScope && localStorage.getItem("token") === pollScope.token && sessionStorage.getItem(storageKey(pollScope.token)) === pollScope.key) {
                setCreatedOrder(previous => previous?.id === order.id ? order : previous);
            }
        },
    });

    const { status: reservationStatus, canContinuePayment } = useReservationCountdown(createdOrder, polling.getServerNow);

    // Formato de precios colombianos.

    const formatCOP = (amount: number) =>

        new Intl.NumberFormat("es-CO", {

            style: "currency",

            currency: "COP",

            maximumFractionDigits: 0,

        }).format(amount);

    // Consultar el carrito sin crear ninguna orden.

    const loadCart = async () => {

        setLoading(true);

        setError("");

        try {

            const token = localStorage.getItem("token");

            if (!token) {

                setError("Inicia sesión para continuar con tu compra.");

                return;

            }

            const res = await fetch("/api/cart", {

                headers: {

                    Authorization: `Bearer ${token}`,

                },

            });

            const data = await res.json();

            if (!res.ok) {

                setError(data.message || "No se pudo consultar tu carrito.");

                return;

            }

            if (!Array.isArray(data)) {

                setError("No se pudo obtener la información del carrito.");

                return;

            }

            setCartItems(data);

        } catch (error) {

            console.error("Error consultando carrito:", error);

            setError("Ocurrió un error al cargar tu pedido.");

        } finally {

            setLoading(false);

        }

    };

    useEffect(() => {

        loadCart();

    }, []);

// ==========================================

// CARGAR WHATSAPP OFICIAL DE LA TIENDA

// ==========================================

    useEffect(() => {

        let cancelled = false;

        const loadStoreWhatsapp = async () => {

            try {

                const res = await fetch("/api/store/settings", {

                    cache: "no-store",

                });

                if (!res.ok) {

                    throw new Error(

                        "No se pudo consultar la configuración"

                    );

                }

                const data = await res.json();

                if (!cancelled) {

                    setStoreWhatsapp(data.whatsapp || "");

                }

            } catch (error) {

                console.error(

                    "Error cargando WhatsApp de la tienda:",

                    error

                );

                if (!cancelled) {

                    toast.error(

                        "No se pudo cargar el contacto de la tienda"

                    );

                }

            } finally {

                if (!cancelled) {

                    setLoadingWhatsapp(false);

                }

            }

        };

        void loadStoreWhatsapp();

        return () => {

            cancelled = true;

        };

    }, []);

    // Consultar un intento sin crear pedidos, incluso si el carrito está vacío.

    const recoverOrder = async () => {

        requestVersion.current++;
        setPollScope(null);
        setRecovering(true);

        setRecoveryError(false);

        setCreatedOrder(null);

        try {

            const token = localStorage.getItem("token");

            if (!token) return;

            const key = sessionStorage.getItem(storageKey(token));

            if (!key) return;

            const res = await fetch(`/api/orders/checkout?checkoutKey=${encodeURIComponent(key)}`, {

                headers: { Authorization: `Bearer ${token}` },

                cache: "no-store",

            });

            if (localStorage.getItem("token") !== token) return;

            if (res.status === 404) {

                // No descartamos la clave: la solicitud original podría seguir en curso.

                setPendingAttempt(true);

                return;

            }

            if (!res.ok) throw new Error("RECOVERY_FAILED");

            const order: CreatedOrder = await res.json();

            if (localStorage.getItem("token") !== token || sessionStorage.getItem(storageKey(token)) !== key) return;
            setPollScope({ token, key });
            setCreatedOrder(order);

            setPendingAttempt(false);

        } catch (error) {

            console.error(error);

            setRecoveryError(true);

        } finally {

            setRecovering(false);

        }

    };

    useEffect(() => { void recoverOrder(); }, []);

    // Calcular el valor total de los productos.

    const subtotal = cartItems.reduce(

        (total, item) =>

            total + item.product.price * item.quantity,

        0

    );

    // Comprobar que todos los productos tengan variante

    // y que todavía exista stock suficiente.

    const invalidItems = cartItems.filter(

        (item) =>

            !item.variant ||

            item.variant.stock < item.quantity ||

            item.quantity <= 0

    );

    // Normalizar el número para utilizarlo en wa.me

    const digits = storeWhatsapp.replace(/\D/g, "");

    const whatsappNumber = digits.length === 10 ? `57${digits}` : digits;

    // Comprobar que existe un número configurado

    const whatsappReady =

        !loadingWhatsapp && /^57[0-9]{10}$/.test(whatsappNumber);

    const canCreateOrder =

        cartItems.length > 0 &&

        invalidItems.length === 0 &&

        !creatingOrder && !recovering && !recoveryError && !createdOrder &&

        whatsappReady;

    const getCheckoutKey = (token: string) => {

        const name = storageKey(token);

        let key = sessionStorage.getItem(name);

        if (!key) {

            // getRandomValues también funciona en HTTP local.

            const bytes = crypto.getRandomValues(new Uint8Array(16));

            bytes[6] = (bytes[6] & 15) | 64;

            bytes[8] = (bytes[8] & 63) | 128;

            const hex = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");

            key = `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;

            sessionStorage.setItem(name, key);

        }

        return key;

    };

    // Crear la orden únicamente cuando el cliente lo solicite.

    const sendOrderToWhatsApp = async () => {

        if (checkoutInProgress.current || recovering || recoveryError || createdOrder) return;

        if (!whatsappReady) {

            toast.error("WhatsApp no está configurado. Intenta nuevamente más tarde.");

            return;

        }

        if (cartItems.length === 0) {

            toast.error("Tu carrito está vacío.");

            return;

        }

        if (invalidItems.length > 0) {

            toast.error(

                "Revisa las tallas, colores y existencias de tus productos."

            );

            return;

        }

        checkoutInProgress.current = true;

        setCreatingOrder(true);

        try {

            const token = localStorage.getItem("token");

            if (!token) {

                toast.error("Inicia sesión para continuar.");

                return;

            }

            const checkoutKey = getCheckoutKey(token);

            // Aquí se crea la orden en la base de datos.

            const res = await fetch("/api/orders/checkout", {

                method: "POST",

                headers: {

                    "Content-Type": "application/json",

                    Authorization: `Bearer ${token}`,

                },

                body: JSON.stringify({

                    checkoutKey,

                }),

            });

            const data: CreatedOrder = await res.json();

            if (!res.ok) {

                toast.error(

                    (data as any).message || "No se pudo crear el pedido."

                );

                // Actualizar el carrito por si cambió el stock.

                await loadCart();

                await recoverOrder();

                return;

            }

            if (localStorage.getItem("token") !== token) return;

            if (sessionStorage.getItem(storageKey(token)) !== checkoutKey) return;
            setPollScope({ token, key: checkoutKey });
            setCreatedOrder(data);

            setPendingAttempt(false);

            await loadCart();

            // Sincronizar el carrito sin impedir que

            // el cliente continúe si ocurre un error.

            try {

                await refreshCart();

            } catch (refreshError) {

                console.error(

                    "No se pudo actualizar el carrito:",

                    refreshError

                );

            }

            // El pedido ya está creado.

            // Ahora mostramos al cliente cómo continuar.

            toast.success(

                `Pedido #${data.id} creado correctamente`

            );

        } catch (error) {

            console.error("Error enviando pedido:", error);

            toast.error("No pudimos confirmar la respuesta. Recupera tu intento antes de comprar nuevamente.");

            await recoverOrder();

        } finally {

            checkoutInProgress.current = false;

            setCreatingOrder(false);

        }

    };

    const buildWhatsappUrl = (data: CreatedOrder) => {

        // Construir el detalle real devuelto por el backend.

            const productLines = data.orderItems.flatMap((item, index) => [

                `${index + 1}. ${item.product.name}`,

                `   Talla: ${item.size || "No especificada"}`,

                `   Color: ${item.color || "No especificado"}`,

                `   Cantidad: ${item.quantity}`,

                `   Precio: ${formatCOP(item.unitPrice * item.quantity)}`,

                "",

            ]);

            const messageText = [

                "🛍️ NUEVO PEDIDO - MARTHA STORE",

                "━━━━━━━━━━━━━━━━━━",

                `🧾 Número de pedido: #${data.id}`,

                "",

                "📦 DETALLE DE MI PEDIDO",

                ...productLines,

                "━━━━━━━━━━━━━━━━━━",

                `💰 Subtotal: ${formatCOP(data.subtotal)}`,

                `🎁 Descuento: -${formatCOP(data.discountAmount)}`,

                ...(data.promoCode

                    ? [`🏷️ Código aplicado: ${data.promoCode}`]

                    : []),

                `✅ TOTAL: ${formatCOP(data.totalAmount)}`,

                "━━━━━━━━━━━━━━━━━━",

                "",

                "Hola 👋 Acabo de enviar mi pedido desde Martha Store.",

                "Quisiera continuar con la compra y recibir información sobre los métodos de pago disponibles.",

                "",

                "¡Gracias! 😊",

            ].join("\n");

            // WhatsApp oficial obtenido desde Configuración

            const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(messageText)}`;

        return whatsappUrl;

    };

    // ==========================================

    // VALIDAR SI EL CLIENTE PUEDE PAGAR

    // ==========================================

    const canContinue =

        Boolean(createdOrder) &&

        canContinuePayment;

    // Permitir contactar con la tienda sin

    // solicitar una nueva transferencia.

    const canContactStore =

        reservationStatus === "EXPIRED" ||

        reservationStatus === "CANCELLED" ||

        reservationStatus === "UNDER_REVIEW" ||

        reservationStatus === "UNAVAILABLE";

    const startNewPurchase = async () => {

        const token = localStorage.getItem("token");

        if (!token || !createdOrder) return;

        if (whatsappInProgress.current) return;
        requestVersion.current++;
        setPollScope(null);
        sessionStorage.removeItem(storageKey(token));

        setCreatedOrder(null);

        setPendingAttempt(false);

        await loadCart();

    };

// ==========================================

// VERIFICAR PEDIDO Y ABRIR WHATSAPP

// ==========================================

    const openWhatsapp = async () => {

        if (whatsappInProgress.current) return;

        const token = localStorage.getItem("token");

        if ( !token || !createdOrder || !whatsappReady

        ) { return;}

        requestVersion.current++;
        whatsappInProgress.current = true;

        setVerifyingOrder(true);

        try {

            // Recuperar la clave del pedido actual.

            const key = sessionStorage.getItem(

                storageKey(token)

            );

            if (!key) {

                toast.error(

                    "No se pudo recuperar tu pedido."

                );

                return;

            }

            // Consultar nuevamente el backend

            // antes de continuar con el pago.

            const res = await fetch(

                `/api/orders/checkout?checkoutKey=${encodeURIComponent(key)}`,

                {

                    headers: {

                        Authorization: `Bearer ${token}`,

                    },

                    cache: "no-store",

                }

            );

            if (!res.ok) {

                throw new Error("RECOVERY_FAILED");

            }

            const order: CreatedOrder = await res.json();

            // Comprobar que la sesión y el intento

            // de compra no hayan cambiado.

            if (

                localStorage.getItem("token") !== token ||

                sessionStorage.getItem(storageKey(token)) !== key

            ) {

                return;

            }

            if (order.id !== createdOrder.id) {

                throw new Error("ORDER_MISMATCH");

            }

            // Actualizar la información del pedido.

            setCreatedOrder(order);

            // Verificar el estado actualizado

            // del pago y la fecha de vencimiento.

            // Usar la hora de esta respuesta, no el reloj local del cliente.
            const serverTime = readServerTime(res);
            if (serverTime === null) {
                toast.error("No pudimos verificar la hora del servidor. Intenta nuevamente.");
                return;
            }
            if (!canContinueReservationPayment(order, serverTime)) {

                toast.error(

                    "Este pedido ya no está disponible " +

                    "para realizar un nuevo pago."

                );

                return;

            }

            // Continuar únicamente si la reserva

            // y el estado del pago lo permiten.

            window.location.href =

                buildWhatsappUrl(order);

        } catch (error) {

            console.error(

                "Error verificando el pedido:",

                error

            );

            toast.error(

                "No pudimos verificar el pedido. " +

                "Intenta nuevamente."

            );

        } finally {

            whatsappInProgress.current = false;

            setVerifyingOrder(false);

        }

    };

    // ==========================================

    // CONTACTAR CON LA TIENDA

    // SIN SOLICITAR UN NUEVO PAGO

    // ==========================================

    const contactStoreAboutOrder = () => {

        if ( !createdOrder || !whatsappReady

        ) {

            return;

        }

        const messageText = [

            "Hola 👋 Martha Store.",

            "",

            `Quisiera consultar el estado de mi pedido #${createdOrder.id}.`,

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

    return (

        <div className="min-h-screen bg-gradient-to-b from-white to-gray-100">

            <Navbar />

            <main className="mx-auto w-full max-w-4xl px-4 py-10 md:px-6 md:py-12">

                <BackButton />

                {recovering && <p className="mt-4">Verificando compra anterior...</p>}

                {(recoveryError || pendingAttempt) && (

                    <div className="mt-4 rounded-xl bg-yellow-50 p-4">

                        <p>No se ha confirmado el resultado del intento anterior. Puedes consultar nuevamente o reintentar con la misma clave si hay productos en el carrito.</p>

                        <button onClick={recoverOrder} className="mt-2 underline">Consultar pedido</button>

                        <a href="/my-orders" className="ml-4 underline">Mis pedidos</a>

                    </div>

                )}

                {/* CONFIRMACIÓN DEL PEDIDO Y RESERVA          */}

                {createdOrder && !recovering && (

                    <div className="mt-6 rounded-3xl border border-green-200 bg-green-50 p-5 shadow-sm md:p-6">

                        {/* ICONO DE CONFIRMACIÓN */}

                        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-2xl text-green-700">

                            ✓

                        </div>

                        {/* TÍTULO */}

                        <h2 className="text-xl font-black text-gray-900 md:text-2xl">

                            ¡Tu pedido fue registrado!

                        </h2>

                        {/* INFORMACIÓN DEL PEDIDO */}

                        <p className="mt-2 text-sm leading-6 text-gray-700">

                            Tu pedido #{createdOrder.id} ya está guardado.

                            {" "}

                            {canContinue

                                ? "Puedes continuar por WhatsApp para coordinar el pago."

                                : "Consulta la información actualizada de tu pedido."}

                        </p>

                        {/* TOTAL DEFINITIVO */}

                        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-y border-green-200 py-4">

                            <span className="text-sm font-medium text-gray-600">

                                Total de tu pedido

                            </span>

                            <strong className="text-2xl font-black tracking-tight text-gray-900">

                                {formatCOP(createdOrder.totalAmount)}

                            </strong>

                        </div>

                        {/* ================================== */}

                        {/* CONTADOR DE RESERVA                */}

                        {/* ================================== */}

                        <div className="mt-5">

                            <ReservationCountdown

                                order={createdOrder}
                                getNow={polling.getServerNow}

                            />

                        </div>

                        {/* Estado discreto de sincronización */}
                        {createdOrder.status !== "CANCELLED" && !createdOrder.payment.some(p => p.status === "PAID") && (
                            <p role="status" className={`mt-3 text-center text-xs ${polling.syncError ? "text-amber-700" : "text-gray-500"}`}>
                                {polling.syncError ? "No pudimos actualizar el pedido. Mostrando última información." : polling.isSyncing ? "Actualizando información..." : polling.lastSyncedAt ? "Información sincronizada automáticamente" : "Esperando sincronización..."}
                            </p>
                        )}

                        {/* ================================== */}

                        {/* CONTINUAR CON EL PAGO              */}

                        {/* ================================== */}

                        {canContinue && (

                            <button

                                type="button"

                                onClick={openWhatsapp}

                                disabled={

                                    !whatsappReady ||

                                    verifyingOrder

                                }

                                className="mt-5 flex w-full items-center justify-center gap-3 rounded-full bg-green-600 px-6 py-4 font-bold text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"

                            >

                                <span className="text-xl">

                                    💬

                                </span>

                                {verifyingOrder

                                    ? "Verificando tu pedido..."

                                    : "Abrir WhatsApp"}

                            </button>

                        )}

                        {/* ================================== */}

                        {/* CONTACTAR CON LA TIENDA            */}

                        {/* ================================== */}

                        {canContactStore && (

                            <button

                                type="button"

                                onClick={contactStoreAboutOrder}

                                disabled={

                                    !whatsappReady ||

                                    verifyingOrder

                                }

                                className="mt-5 flex w-full items-center justify-center gap-3 rounded-full border border-green-600 bg-white px-6 py-4 font-semibold text-green-700 transition hover:bg-green-100 disabled:cursor-not-allowed disabled:opacity-50"

                            >

                                <span>

                                    💬

                                </span>

                                Contactar con la tienda

                            </button>

                        )}

                        {/* CONTACTO NO DISPONIBLE */}

                        {(canContinue || canContactStore) &&

                            !loadingWhatsapp &&

                            !whatsappReady && (

                            <p className="mt-3 rounded-xl bg-yellow-50 p-3 text-xs leading-5 text-yellow-800">

                                El contacto de WhatsApp no está disponible

                                temporalmente. Intenta nuevamente más tarde.

                            </p>

                        )}

                        {/* ================================== */}

                        {/* INICIAR UNA NUEVA COMPRA            */}

                        {/* ================================== */}

                        <button

                            type="button"

                            onClick={startNewPurchase}

                            disabled={verifyingOrder}

                            className="mt-3 w-full rounded-full border border-gray-300 bg-white px-6 py-4 font-semibold text-gray-800 transition hover:bg-gray-100 disabled:opacity-50"

                        >

                            Iniciar una nueva compra

                        </button>

                        {/* ================================== */}

                        {/* MIS PEDIDOS                        */}

                        {/* ================================== */}

                        <a

                            href="/my-orders"

                            className="mt-3 flex w-full items-center justify-center rounded-full border border-gray-300 bg-white px-6 py-4 text-center font-semibold text-gray-800 transition hover:bg-gray-100"

                        >

                            Ver mis pedidos

                        </a>

                        {/* INFORMACIÓN ADICIONAL */}

                        {canContinue && (

                            <p className="mt-4 text-center text-xs leading-5 text-gray-600">

                                Si WhatsApp no se abre, puedes intentarlo

                                nuevamente desde este botón.

                                No necesitas crear otro pedido.

                            </p>

                        )}

                    </div>

                )}

                <p className="mt-6 text-sm font-semibold uppercase tracking-[0.35em] text-gray-400">

                    Checkout

                </p>

                <h1 className="mt-2 text-3xl font-black tracking-tight text-gray-900 md:text-5xl">

                    Tu pedido

                </h1>

                <p className="mt-3 text-gray-500">

                    Revisa tus productos, tallas y colores antes de enviar

                    tu pedido a nuestro equipo.

                </p>

                <section className="mt-8 space-y-6 rounded-3xl border border-gray-100 bg-white p-5 shadow-xl md:p-8">

                    {/* CARGANDO CARRITO */}

                    {loading && (

                        <div className="py-12 text-center">

                            <p className="font-semibold text-gray-700">

                                Cargando tu pedido...

                            </p>

                        </div>

                    )}

                    {/* ERROR */}

                    {!loading && error && (

                        <div className="rounded-2xl bg-red-50 p-5 text-center">

                            <p className="font-semibold text-red-700">

                                {error}

                            </p>

                            <button

                                onClick={loadCart}

                                className="mt-4 rounded-full bg-black px-6 py-3 text-sm font-bold text-white"

                            >

                                Intentar nuevamente

                            </button>

                        </div>

                    )}

                    {/* CARRITO VACÍO */}

                    {!createdOrder && !loading && !error && cartItems.length === 0 && (

                        <div className="py-12 text-center">

                            <div className="text-5xl">🛍️</div>

                            <h2 className="mt-4 text-xl font-bold text-gray-900">

                                Tu carrito está vacío

                            </h2>

                            <p className="mt-2 text-sm text-gray-500">

                                Agrega algunos productos para preparar tu pedido.

                            </p>

                        </div>

                    )}

                    {/* PRODUCTOS DEL PEDIDO */}

                    {!createdOrder && !loading && !error && cartItems.length > 0 && (

                        <>

                            <div>

                                <h2 className="text-xl font-bold text-gray-900">

                                    Productos seleccionados

                                </h2>

                                <p className="mt-1 text-sm text-gray-500">

                                    {cartItems.length} producto(s) en tu pedido

                                </p>

                            </div>

                            <div className="space-y-4">

                                {cartItems.map((item) => {

                                    const variantAvailable =

                                        item.variant !== null &&

                                        item.variant.stock >= item.quantity;

                                    return (

                                        <div

                                            key={item.id}

                                            className="flex flex-col gap-4 rounded-2xl border border-gray-100 p-4 transition hover:border-gray-200 sm:flex-row sm:items-center"

                                        >

                                            {/* IMAGEN */}

                                            <img

                                                src={

                                                    item.product.imageUrl ||

                                                    "/placeholder.png"

                                                }

                                                alt={item.product.name}

                                                className="h-36 w-full rounded-xl object-contain sm:h-32 sm:w-28"

                                            />

                                            {/* INFORMACIÓN DEL PRODUCTO */}

                                            <div className="flex flex-1 flex-col justify-between">

                                                <div>

                                                    <h3 className="font-bold text-gray-900">

                                                        {item.product.name}

                                                    </h3>

                                                    {item.variant ? (

                                                        <div className="mt-2 space-y-1 text-sm text-gray-500">

                                                            <p>

                                                                Talla:{" "}

                                                                <strong className="text-gray-800">

                                                                    {item.variant.size}

                                                                </strong>

                                                            </p>

                                                            <p>

                                                                Color:{" "}

                                                                <strong className="text-gray-800">

                                                                    {item.variant.color}

                                                                </strong>

                                                            </p>

                                                        </div>

                                                    ) : (

                                                        <p className="mt-2 text-sm font-semibold text-red-600">

                                                            Falta seleccionar una variante.

                                                        </p>

                                                    )}

                                                    <p className="mt-2 text-sm text-gray-500">

                                                        Cantidad: {item.quantity}

                                                    </p>

                                                </div>

                                            </div>

                                            {/* PRECIO ÚNICO DEL PRODUCTO */}

                                            <div className="flex items-center justify-between border-t border-gray-100 pt-3 sm:min-w-[135px] sm:justify-end sm:border-0 sm:pt-0">

                                                <span className="text-sm text-gray-500 sm:hidden">

                                                    Total

                                                </span>

                                                <strong className="text-lg font-bold text-gray-900">

                                                    {formatCOP(

                                                        item.product.price *

                                                        item.quantity

                                                    )}

                                                </strong>

                                            </div>

                                            {!variantAvailable && (

                                                <p className="text-sm font-semibold text-red-600 sm:hidden">

                                                    Producto no disponible en la cantidad seleccionada.

                                                </p>

                                            )}

                                            {!variantAvailable && (

                                                <p className="hidden text-sm font-semibold text-red-600 sm:block">

                                                    Producto no disponible en la cantidad seleccionada.

                                                </p>

                                            )}

                                        </div>

                                    );

                                })}

                            </div>

                            {/* RESUMEN DE PRECIOS */}

                            <div className="rounded-2xl border border-gray-100 bg-gray-50 p-5 md:p-6">

                                <div className="flex items-center justify-between">

                                    <h3 className="font-bold text-gray-900">

                                        Resumen de tu pedido

                                    </h3>

                                    <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-gray-500">

                                        {cartItems.length} producto(s)

                                    </span>

                                </div>

                                <div className="mt-5 flex items-center justify-between gap-4">

                                    <div>

                                        <p className="text-sm font-medium text-gray-600">

                                            Total estimado

                                        </p>

                                        <p className="mt-1 text-xs text-gray-400">

                                            Antes de aplicar descuentos

                                        </p>

                                    </div>

                                    <strong className="text-2xl font-black tracking-tight text-gray-900 md:text-3xl">

                                        {formatCOP(subtotal)}

                                    </strong>

                                </div>

                                <div className="mt-4 border-t border-gray-200 pt-4">

                                    <p className="text-xs leading-5 text-gray-500">

                                        Si tienes un beneficio promocional disponible,

                                        se aplicará al generar tu pedido. El total

                                        definitivo se mostrará en WhatsApp.

                                    </p>

                                </div>

                            </div>

                            {/* INFORMACIÓN DE WHATSAPP */}

                            <div className="rounded-2xl border border-green-100 bg-green-50 p-5">

                                <h3 className="font-bold text-gray-900">

                                    Completa tu compra por WhatsApp

                                </h3>

                                <p className="mt-2 text-sm leading-6 text-gray-600">

                                    Al enviar tu pedido, nuestro equipo recibirá

                                    los productos y sus variantes. Un asesor te

                                    ayudará a completar la compra y coordinar

                                    el pago.

                                </p>

                            </div>

                            {/* VALIDACIÓN Y ENVÍO */}

                            {invalidItems.length > 0 && (

                                <p className="text-sm font-semibold text-red-600">

                                    Revisa los productos que presentan problemas

                                    de talla, color o disponibilidad antes de continuar.

                                </p>

                            )}

                            {!loadingWhatsapp && !whatsappReady && (

                                <p className="rounded-xl bg-yellow-50 p-4 text-sm font-medium text-yellow-800">

                                    El contacto de WhatsApp de la tienda no está disponible.

                                    Por favor, intenta nuevamente más tarde.

                                </p>

                            )}

                            {!createdOrder && (

                                <button

                                    onClick={sendOrderToWhatsApp}

                                    disabled={!canCreateOrder}

                                    className="flex w-full items-center justify-center gap-3 rounded-full bg-green-600 px-6 py-4 font-bold text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"

                                >

                                    <span className="text-xl">💬</span>

                                    {creatingOrder

                                        ? "Preparando tu pedido..."

                                        : "Enviar pedido por WhatsApp"}

                                </button>

                            )}

                            <p className="text-center text-xs leading-5 text-gray-400">

                                Tu pedido solo se registrará cuando pulses

                                el botón de envío. El pago se coordinará

                                directamente con nuestro asesor.

                            </p>

                        </>

                    )}

                </section>

            </main>

        </div>

    );

}