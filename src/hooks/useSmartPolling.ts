import {
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";

// ==========================================
// CONFIGURACIÓN GENERAL
// ==========================================

// Intervalo predeterminado de 15 segundos.

const DEFAULT_INTERVAL_MS = 15_000;

// Evitar consultas excesivamente frecuentes.

const MIN_INTERVAL_MS = 5_000;

// Tiempo máximo de espera de una solicitud.

const REQUEST_TIMEOUT_MS = 12_000;

// ==========================================
// TIPOS DE DATOS
// ==========================================

export interface PollingResult<T> {

    data: T;

    serverTime?: number | null;
}

interface UseSmartPollingOptions<T> {

    // Activar o desactivar la sincronización.

    enabled: boolean;

    // Identificar el recurso o sesión actual.

    scopeKey?: string;

    // Intervalo entre consultas.

    intervalMs?: number;

    // Ejecutar una consulta al iniciar.

    immediate?: boolean;

    // Función encargada de consultar el servidor.

    fetcher: (
        signal: AbortSignal
    ) => Promise<PollingResult<T>>;

    // Función ejecutada al recibir datos válidos.

    onSuccess: (data: T) => void;

    // Función opcional para gestionar errores.

    onError?: (error: Error) => void;
}

// ==========================================
// OBTENER HORA DEL SERVIDOR
// ==========================================

export function readServerTime(
    response: Response
): number | null {

    const header = response.headers.get(
        "X-Server-Time"
    );

    if (!header || !header.trim()) {

        return null;
    }

    const serverTime = Number(header);

    if (
        !Number.isSafeInteger(serverTime) ||
        serverTime <= 0
    ) {

        return null;
    }

    return serverTime;
}

// ==========================================
// HOOK PRINCIPAL
// ==========================================

export default function useSmartPolling<T>({

    enabled,

    scopeKey = "default",

    intervalMs = DEFAULT_INTERVAL_MS,

    immediate = true,

    fetcher,

    onSuccess,

    onError,

}: UseSmartPollingOptions<T>) {

    // ==========================================
    // ESTADOS DE SINCRONIZACIÓN
    // ==========================================

    const [isSyncing, setIsSyncing] =
        useState(false);

    const [syncError, setSyncError] =
        useState<string | null>(null);

    const [lastSyncedAt, setLastSyncedAt] =
        useState<number | null>(null);

    const [serverOffset, setServerOffset] =
        useState(0);

    const [hasServerTime, setHasServerTime] =
        useState(false);

    // ==========================================
    // REFERENCIAS INTERNAS
    // ==========================================

    const serverClockRef = useRef<{

        serverTime: number;

        performanceTime: number;

    } | null>(null);

    // Mantener las funciones actualizadas
    // sin reiniciar continuamente el polling.

    const fetcherRef = useRef(fetcher);

    const onSuccessRef = useRef(onSuccess);

    const onErrorRef = useRef(onError);

    const refreshRef = useRef<
        () => Promise<boolean>
    >(async () => false);

    useEffect(() => {

        fetcherRef.current = fetcher;

        onSuccessRef.current = onSuccess;

        onErrorRef.current = onError;

    }, [fetcher, onSuccess, onError]);

    // ==========================================
    // VALIDAR INTERVALO
    // ==========================================

    const safeInterval = Number.isFinite(intervalMs)

        ? Math.max(
            MIN_INTERVAL_MS,
            intervalMs
        )

        : DEFAULT_INTERVAL_MS;

    // ==========================================
    // REINICIAR DATOS AL CAMBIAR DE RECURSO
    // ==========================================

    useEffect(() => {

        serverClockRef.current = null;

        setServerOffset(0);

        setHasServerTime(false);

        setLastSyncedAt(null);

        setSyncError(null);

    }, [scopeKey]);

    // ==========================================
    // MOTOR DE SINCRONIZACIÓN
    // ==========================================

    useEffect(() => {

        if (!enabled) {

            setIsSyncing(false);

            refreshRef.current =
                async () => false;

            return;
        }

        let disposed = false;

        let requestInProgress = false;

        let timer: number | null = null;

        let requestTimeout: number | null = null;

        let controller: AbortController | null = null;

        // ======================================
        // LIMPIAR TEMPORIZADORES
        // ======================================

        const clearTimer = () => {

            if (timer !== null) {

                window.clearTimeout(timer);

                timer = null;
            }
        };

        // ======================================
        // COMPROBAR CONDICIONES DE CONSULTA
        // ======================================

        const canPoll = () => {

            return (

                !disposed &&

                document.visibilityState === "visible" &&

                navigator.onLine
            );
        };

        // ======================================
        // PROGRAMAR SIGUIENTE CONSULTA
        // ======================================

        const scheduleNext = () => {

            clearTimer();

            if (!canPoll()) return;

            timer = window.setTimeout(() => {

                timer = null;

                void runPolling();

            }, safeInterval);
        };

        // ======================================
        // EJECUTAR CONSULTA AL SERVIDOR
        // ======================================

        const runPolling = async (): Promise<boolean> => {

            if (
                !canPoll() ||
                requestInProgress
            ) {

                return false;
            }

            clearTimer();

            requestInProgress = true;

            const requestController =
                new AbortController();

            controller = requestController;

            let timedOut = false;

            setIsSyncing(true);

            // Registrar el inicio de la solicitud.

            const startedAt = performance.now();

            // Cancelar solicitudes demasiado lentas.

            requestTimeout = window.setTimeout(() => {

                timedOut = true;

                requestController.abort();

            }, REQUEST_TIMEOUT_MS);

            try {

                // Ejecutar la consulta proporcionada
                // por la página que utiliza el hook.

                const result = await fetcherRef.current(
                    requestController.signal
                );

                const receivedAt = performance.now();

                // Ignorar respuestas de solicitudes
                // canceladas o de páginas desmontadas.

                if (
                    disposed ||
                    requestController.signal.aborted
                ) {

                    return false;
                }

                // ==============================
                // SINCRONIZAR HORA DEL SERVIDOR
                // ==============================

                if (

                    typeof result.serverTime === "number" &&

                    Number.isSafeInteger(result.serverTime) &&

                    result.serverTime > 0

                ) {

                    const roundTripTime = Math.max(

                        0,

                        receivedAt - startedAt
                    );

                    // Estimación de la latencia de ida
                    // o vuelta de la solicitud.

                    const estimatedLatency =
                        roundTripTime / 2;

                    const estimatedServerTime =

                        result.serverTime +

                        estimatedLatency;

                    // Guardar una referencia temporal
                    // independiente del reloj del sistema.

                    serverClockRef.current = {

                        serverTime: estimatedServerTime,

                        performanceTime: receivedAt,
                    };

                    setServerOffset(

                        estimatedServerTime - Date.now()
                    );

                    setHasServerTime(true);
                }

                // ==============================
                // ACTUALIZAR DATOS DE LA PÁGINA
                // ==============================

                onSuccessRef.current(result.data);

                setLastSyncedAt(Date.now());

                setSyncError(null);

                return true;

            } catch (error: unknown) {

                // No mostrar errores cuando el usuario
                // simplemente abandona la página.

                if (disposed) {

                    return false;
                }

                if (
                    requestController.signal.aborted &&
                    !timedOut
                ) {

                    return false;
                }

                const pollingError = timedOut

                    ? new Error(
                        "El servidor tardó demasiado en responder."
                    )

                    : error instanceof Error

                        ? error

                        : new Error(
                            "No se pudo sincronizar la información."
                        );

                setSyncError(pollingError.message);

                onErrorRef.current?.(pollingError);

                // No eliminar los datos anteriores.

                return false;

            } finally {

                if (requestTimeout !== null) {

                    window.clearTimeout(
                        requestTimeout
                    );

                    requestTimeout = null;
                }

                requestInProgress = false;

                controller = null;

                if (!disposed) {

                    setIsSyncing(false);

                    // Programar la siguiente consulta
                    // después de terminar la actual.

                    scheduleNext();
                }
            }
        };

        // ======================================
        // ACTUALIZACIÓN MANUAL
        // ======================================

        refreshRef.current = runPolling;

        // ======================================
        // CAMBIOS DE VISIBILIDAD
        // ======================================

        const handleVisibilityChange = () => {

            if (
                document.visibilityState !== "visible"
            ) {

                clearTimer();

                return;
            }

            // Actualizar al regresar a la pestaña.

            void runPolling();
        };

        // ======================================
        // RECUPERAR CONEXIÓN A INTERNET
        // ======================================

        const handleOnline = () => {

            void runPolling();
        };

        const handleOffline = () => {

            clearTimer();

            controller?.abort();

            if (!disposed) {

                setSyncError(
                    "Sin conexión a Internet."
                );
            }
        };

        // ======================================
        // REGISTRAR EVENTOS DEL NAVEGADOR
        // ======================================

        document.addEventListener(

            "visibilitychange",

            handleVisibilityChange
        );

        window.addEventListener(

            "online",

            handleOnline
        );

        window.addEventListener(

            "offline",

            handleOffline
        );

        // ======================================
        // INICIAR SINCRONIZACIÓN
        // ======================================

        if (!navigator.onLine) {

            setSyncError(
                "Sin conexión a Internet."
            );

        } else if (immediate) {

            void runPolling();

        } else {

            scheduleNext();
        }

        // ======================================
        // LIMPIEZA DEL HOOK
        // ======================================

        return () => {

            disposed = true;

            clearTimer();

            if (requestTimeout !== null) {

                window.clearTimeout(
                    requestTimeout
                );
            }

            // Cancelar cualquier solicitud pendiente.

            controller?.abort();

            // Eliminar eventos registrados.

            document.removeEventListener(

                "visibilitychange",

                handleVisibilityChange
            );

            window.removeEventListener(

                "online",

                handleOnline
            );

            window.removeEventListener(

                "offline",

                handleOffline
            );

            refreshRef.current =
                async () => false;
        };

    }, [

        enabled,

        scopeKey,

        safeInterval,

        immediate,

    ]);

    // ==========================================
    // ACTUALIZAR MANUALMENTE
    // ==========================================

    const refresh = useCallback(() => {

        return refreshRef.current();

    }, []);

    // ==========================================
    // OBTENER HORA CORREGIDA DEL SERVIDOR
    // ==========================================

    const getServerNow = useCallback(() => {

        const clock = serverClockRef.current;

        // Mientras no exista sincronización,
        // utilizar provisionalmente la hora local.

        if (
            !clock ||
            typeof performance === "undefined"
        ) {

            return Date.now();
        }

        const elapsedTime =

            performance.now() -

            clock.performanceTime;

        return (

            clock.serverTime +

            Math.max(0, elapsedTime)
        );

    }, []);

    // ==========================================
    // INFORMACIÓN DISPONIBLE PARA LAS PÁGINAS
    // ==========================================

    return {

        isSyncing,

        syncError,

        lastSyncedAt,

        serverOffset,

        hasServerTime,

        getServerNow,

        refresh,
    };
}