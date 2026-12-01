import { useEffect, useState } from "react";

import {

    ORDER_RESERVATION_MINUTES,

} from "../lib/orderReservation";

// ==========================================

// TIPOS DE DATOS

// ==========================================

export type ReservationOrder = {

    status: string;

    expiresAt: string | null;

    expiredAt: string | null;

    paymentUnderReview: boolean;

    payment: {

        status: string;

    }[];

};

type ReservationCountdownProps = {

    order: ReservationOrder;

    // Permite reutilizar el componente

    // en diferentes diseños de la tienda.

    compact?: boolean;

    getNow?: () => number;

};

export type ReservationStatus =

    | "ACTIVE"

    | "EXPIRED"

    | "UNDER_REVIEW"

    | "PAID"

    | "CANCELLED"

    | "NO_RESERVATION"

    | "UNAVAILABLE";

// ==========================================

// CONFIGURACIÓN

// ==========================================

const MINUTE_MS = 60 * 1000;

const WARNING_TIME_MS = 5 * MINUTE_MS;

const INITIAL_RESERVATION_MS =

    ORDER_RESERVATION_MINUTES * MINUTE_MS;

// ==========================================

// CALCULAR TIEMPO RESTANTE

// ==========================================

export function getRemainingReservationTime(

    expiresAt: string | null,

    currentTime: number = Date.now()

): number {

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

}

// ==========================================

// OBTENER ESTADO REAL DE LA RESERVA

// ==========================================

export function getReservationStatus(

    order: ReservationOrder,

    currentTime: number = Date.now()

): ReservationStatus {

    const payments = order.payment || [];

    const hasPaidPayment = payments.some(

        (payment) => payment.status === "PAID"

    );

    const hasPendingPayment = payments.some(

        (payment) => payment.status === "PENDING"

    );

    // 1. Un pedido cancelado no puede

    // continuar con el proceso de pago.

    if (order.status === "CANCELLED") {

        return "CANCELLED";

    }

    // 2. Un pago confirmado no necesita contador.

    if (hasPaidPayment) {

        return "PAID";

    }

    // 3. Si el administrador está revisando

    // el pago, el inventario permanece protegido.

    if (order.paymentUnderReview) {

        return "UNDER_REVIEW";

    }

    // 4. Comprobar que el pedido pueda pagarse.

    if (

        order.status !== "PENDING" ||

        !hasPendingPayment

    ) {

        return "UNAVAILABLE";

    }

    // 5. Compatibilidad con pedidos anteriores

    // al sistema de reservas.

    if (order.expiresAt === null) {

        return "NO_RESERVATION";

    }

    // No permitir pagos si la información

    // de vencimiento es inválida o incompleta.

    if (

        !order.expiresAt ||

        !Number.isFinite(

            new Date(order.expiresAt).getTime()

        )

    ) {

        return "UNAVAILABLE";

    }

    // 6. Comprobar si terminó el tiempo.

    if (

        getRemainingReservationTime(

            order.expiresAt,

            currentTime

        ) === 0

    ) {

        return "EXPIRED";

    }

    // 7. La reserva continúa vigente.

    return "ACTIVE";

}

// ==========================================

// VALIDAR SI EL CLIENTE PUEDE CONTINUAR

// CON EL PROCESO NORMAL DE PAGO

// ==========================================

export function canContinueReservationPayment(

    order: ReservationOrder,

    currentTime: number = Date.now()

): boolean {

    const status = getReservationStatus(

        order,

        currentTime

    );

    return (

        status === "ACTIVE" ||

        status === "NO_RESERVATION"

    );

}

// ==========================================

// FORMATO DEL CONTADOR

// ==========================================

export function formatReservationTime(

    milliseconds: number

): string {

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

    const formattedMinutes =

        String(minutes).padStart(2, "0");

    const formattedSeconds =

        String(seconds).padStart(2, "0");

    // Mostrar HH:MM:SS cuando exista

    // una extensión superior a una hora.

    if (hours > 0) {

        return (

            `${String(hours).padStart(2, "0")}:` +

            `${formattedMinutes}:` +

            formattedSeconds

        );

    }

    // Para reservas normales usamos MM:SS.

    return `${formattedMinutes}:${formattedSeconds}`;

}

// ==========================================

// HOOK REUTILIZABLE DEL CONTADOR

// ==========================================

export function useReservationCountdown(

    order: ReservationOrder | null,
    getNow: () => number = Date.now

) {

    const [currentTime, setCurrentTime] =

        useState<number | null>(null);

    useEffect(() => {

        // Obtener la hora real del dispositivo.

        setCurrentTime(getNow());

        const interval = window.setInterval(() => {

            setCurrentTime(getNow());

        }, 1000);

        // Eliminar el intervalo cuando

        // el componente sea desmontado.

        return () => {

            window.clearInterval(interval);

        };

    }, [getNow]);

    const ready = currentTime !== null;

    const status = order && ready

        ? getReservationStatus(

            order,

            currentTime

        )

        : null;

    const remainingTime = order && ready

        ? getRemainingReservationTime(

            order.expiresAt,

            currentTime

        )

        : 0;

    const canContinuePayment = order && ready

        ? canContinueReservationPayment(

            order,

            currentTime

        )

        : false;

    const isLowTime =

        remainingTime <= WARNING_TIME_MS;

    // La barra representa los 40 minutos

    // iniciales de reserva.

    // Si el administrador extiende el tiempo,

    // nunca permitimos que supere el 100%.

    const progressPercentage = Math.min(

        100,

        Math.max(

            0,

            (

                remainingTime /

                INITIAL_RESERVATION_MS

            ) * 100

        )

    );

    return {

        ready,

        status,

        remainingTime,

        canContinuePayment,

        isLowTime,

        progressPercentage,

        formattedTime:

            formatReservationTime(remainingTime),

    };

}

// ==========================================

// COMPONENTE VISUAL

// ==========================================

export default function ReservationCountdown({

    order,

    compact = false,
    getNow,

}: ReservationCountdownProps) {

    const {

        ready,

        status,

        formattedTime,

        isLowTime,

        progressPercentage,

    } = useReservationCountdown(order, getNow);

    const containerPadding = compact

        ? "p-3"

        : "p-5 md:p-6";

    // ======================================

    // CARGANDO INFORMACIÓN

    // ======================================

    if (!ready) {

        return (

            <div

                className={`rounded-2xl border border-gray-200 bg-white ${containerPadding}`}

            >

                <p className="text-sm text-gray-500">

                    Consultando tiempo de reserva...

                </p>

            </div>

        );

    }

    // ======================================

    // PEDIDO CANCELADO

    // ======================================

    if (status === "CANCELLED") {

        return (

            <div

                className={`rounded-2xl border border-red-200 bg-red-50 ${containerPadding}`}

            >

                <p className="text-sm font-bold text-red-700">

                    {order.expiredAt

                        ? "Reserva cancelada por vencimiento"

                        : "Pedido cancelado"}

                </p>

                <p className="mt-2 text-xs leading-5 text-red-600">

                    Este pedido ya no está disponible

                    para realizar un nuevo pago.

                    Si ya transferiste dinero,

                    comunícate con nuestro equipo.

                </p>

            </div>

        );

    }

    // ======================================

    // PAGO CONFIRMADO

    // ======================================

    if (status === "PAID") {

        return (

            <div

                className={`rounded-2xl border border-green-200 bg-green-50 ${containerPadding}`}

            >

                <div className="flex items-center gap-3">

                    <span

                        aria-hidden="true"

                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-green-100 font-bold text-green-700"

                    >

                        ✓

                    </span>

                    <div>

                        <p className="text-sm font-bold text-green-800">

                            Pago confirmado

                        </p>

                        <p className="mt-1 text-xs leading-5 text-green-700">

                            Gracias por tu compra.

                            Tu pago ha sido verificado.

                        </p>

                    </div>

                </div>

            </div>

        );

    }

    // ======================================

    // PAGO EN REVISIÓN

    // ======================================

    if (status === "UNDER_REVIEW") {

        return (

            <div

                className={`rounded-2xl border border-amber-200 bg-amber-50 ${containerPadding}`}

            >

                <div className="flex items-start gap-3">

                    <svg

                        xmlns="http://www.w3.org/2000/svg"

                        viewBox="0 0 24 24"

                        fill="none"

                        stroke="currentColor"

                        strokeWidth="1.8"

                        strokeLinecap="round"

                        strokeLinejoin="round"

                        aria-hidden="true"

                        className="mt-0.5 h-6 w-6 shrink-0 text-amber-700"

                    >

                        <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z" />

                        <path d="m9 12 2 2 4-4" />

                    </svg>

                    <div>

                        <p className="text-sm font-bold text-amber-800">

                            Estamos verificando tu pago

                        </p>

                        <p className="mt-2 text-xs leading-5 text-amber-700">

                            Tus productos permanecen reservados

                            mientras revisamos tu pago.

                            No necesitas realizar otra transferencia.

                        </p>

                    </div>

                </div>

            </div>

        );

    }

    // ======================================

    // PEDIDOS SIN RESERVA

    // ======================================

    if (status === "NO_RESERVATION") {

        return null;

    }

    // ======================================

    // PAGO NO DISPONIBLE

    // ======================================

    if (status === "UNAVAILABLE") {

        return (

            <div

                className={`rounded-2xl border border-gray-200 bg-gray-50 ${containerPadding}`}

            >

                <p className="text-sm font-semibold text-gray-700">

                    Pago no disponible

                </p>

                <p className="mt-1 text-xs leading-5 text-gray-500">

                    Consulta el estado de tu pedido

                    o comunícate con nuestro equipo.

                </p>

            </div>

        );

    }

    // ======================================

    // RESERVA VENCIDA

    // ======================================

    if (status === "EXPIRED") {

        return (

            <div

                className={`rounded-2xl border border-red-200 bg-red-50 ${containerPadding}`}

            >

                <p className="text-sm font-bold text-red-700">

                    Tu tiempo de reserva terminó

                </p>

                <p className="mt-3 text-3xl font-bold tabular-nums text-red-600">

                    00:00

                </p>

                <div className="mt-3 h-1.5 rounded-full bg-red-100" />

                <p className="mt-3 text-xs leading-5 text-red-700">

                    No realices una nueva transferencia.

                    Si ya pagaste o necesitas más tiempo,

                    comunícate con nuestro equipo para

                    verificar la disponibilidad de tu pedido.

                </p>

            </div>

        );

    }

    // ======================================

    // RESERVA ACTIVA

    // ======================================

    return (

        <div

            className={`rounded-2xl border bg-white shadow-sm transition-colors duration-300 ${

                isLowTime

                    ? "border-red-200"

                    : "border-gray-200"

            } ${containerPadding}`}

        >

            {/* ENCABEZADO */}

            <div className="flex items-center gap-3">

                <div

                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${

                        isLowTime

                            ? "bg-red-50 text-red-600"

                            : "bg-green-50 text-green-700"

                    }`}

                >

                    <svg

                        xmlns="http://www.w3.org/2000/svg"

                        viewBox="0 0 24 24"

                        fill="none"

                        stroke="currentColor"

                        strokeWidth="1.8"

                        strokeLinecap="round"

                        strokeLinejoin="round"

                        aria-hidden="true"

                        className="h-5 w-5"

                    >

                        <circle cx="12" cy="12" r="10" />

                        <path d="M12 6v6l4 2" />

                    </svg>

                </div>

                <div>

                    <p className="text-sm font-bold text-gray-900">

                        Tus productos están reservados

                    </p>

                    <p className="mt-0.5 text-xs text-gray-500">

                        Reserva temporal de inventario

                    </p>

                </div>

            </div>

            {/* CONTADOR */}

            <div

                className={`${

                    compact

                        ? "mt-3 flex flex-wrap items-center justify-between gap-2"

                        : "py-6 text-center"

                }`}

            >

                <p className="text-[11px] font-medium uppercase tracking-widest text-gray-500">

                    Tiempo restante

                </p>

                <p

                    role="timer"

                    aria-live="off"

                    className={`font-bold tabular-nums tracking-tight ${

                        compact

                            ? "text-2xl"

                            : "mt-2 text-4xl md:text-5xl"

                    } ${

                        isLowTime

                            ? "text-red-600"

                            : "text-gray-900"

                    }`}

                >

                    {formattedTime}

                </p>

            </div>

            {/* BARRA DE PROGRESO */}

            <div

                role="progressbar"

                aria-label="Tiempo restante de reserva"

                aria-valuemin={0}

                aria-valuemax={100}

                aria-valuenow={

                    Math.round(progressPercentage)

                }

                aria-valuetext={formattedTime}

                className="mt-3 h-1.5 overflow-hidden rounded-full bg-gray-100"

            >

                <div

                    className={`h-full rounded-full transition-all duration-700 ease-linear motion-reduce:transition-none ${

                        isLowTime

                            ? "bg-red-500"

                            : "bg-green-600"

                    }`}

                    style={{

                        width: `${progressPercentage}%`,

                    }}

                />

            </div>

            {/* MENSAJE INFORMATIVO */}

            <p

                className={`mt-3 text-xs leading-5 ${

                    isLowTime

                        ? "font-medium text-red-600"

                        : "text-gray-500"

                }`}

            >

                {isLowTime

                    ? "Quedan pocos minutos de reserva. Si necesitas más tiempo, comunícate con nuestro equipo."

                    : "Completa tu pago dentro del tiempo disponible para conservar la reserva de tus productos."}

            </p>

        </div>

    );

}