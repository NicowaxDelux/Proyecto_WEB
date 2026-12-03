import AdminLayout from "../../../components/Admin/AdminLayout";
import { useEffect, useState } from "react";

// ==========================================
// TIPOS DE DATOS
// ==========================================

type User = {
    id: number;
    name: string | null;
    email: string;
    role: string;
    createdAt: string;
};

export default function Users() {
    return (
        <AdminLayout>
            <UsersContent />
        </AdminLayout>
    );
}

function UsersContent() {
    // Consultamos los usuarios después de verificar el acceso.
    const [users, setUsers] = useState<User[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [attempt, setAttempt] = useState(0);

    // ==========================================
    // CARGAR USUARIOS
    // ==========================================

    useEffect(() => {
        const controller = new AbortController();

        const loadUsers = async () => {
            setLoading(true);
            setError("");

            try {
                const token = localStorage.getItem("token");
                if (!token) throw new Error("Debes iniciar sesión");

                const res = await fetch("/api/admin/users", {
                    headers: { Authorization: `Bearer ${token}` },
                    signal: controller.signal,
                    cache: "no-store",
                });
                const data = await res.json();

                if (!res.ok || !Array.isArray(data)) {
                    throw new Error("No se pudieron cargar los usuarios");
                }

                if (!controller.signal.aborted) setUsers(data);
            } catch (error) {
                if (!controller.signal.aborted) {
                    console.error(error);
                    setError("No se pudieron cargar los usuarios.");
                }
            } finally {
                if (!controller.signal.aborted) setLoading(false);
            }
        };

        void loadUsers();
        return () => controller.abort();
    }, [attempt]);

    // ==========================================
    // INTERFAZ RESPONSIVE
    // ==========================================

    return (
        <div className="min-w-0 space-y-5 sm:space-y-8">
            <div>
                <h1 className="text-2xl font-semibold sm:text-3xl">Usuarios</h1>
                <p className="mt-2 text-gray-500">Usuarios registrados en la tienda</p>
            </div>

            {loading ? (
                <p role="status" className="rounded-xl border bg-white p-4">Cargando usuarios...</p>
            ) : error ? (
                <div role="alert" className="rounded-xl border bg-white p-4">
                    <p>{error}</p>
                    <button type="button" onClick={() => setAttempt((n) => n + 1)}
                        className="mt-3 min-h-[44px] rounded-lg border px-4 py-2">
                        Reintentar
                    </button>
                </div>
            ) : users.length === 0 ? (
                <p className="rounded-xl border bg-white p-4">No hay usuarios registrados.</p>
            ) : (
                <>
                    {/* Tarjetas para celulares y tablets */}
                    <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:hidden">
                        {users.map((user) => (
                            <article key={user.id} className="min-w-0 space-y-3 rounded-2xl border bg-white p-4">
                                <h2 className="font-semibold [overflow-wrap:anywhere]">{user.name || "Sin nombre"}</h2>
                                <p className="text-sm text-gray-500 [overflow-wrap:anywhere]">{user.email}</p>
                                <div className="border-t pt-3">
                                    <p className="text-xs text-gray-500">Rol</p>
                                    <Role role={user.role} />
                                </div>
                                <div>
                                    <p className="text-xs text-gray-500">Registro</p>
                                    <p className="text-sm">{new Date(user.createdAt).toLocaleDateString("es-CO")}</p>
                                </div>
                            </article>
                        ))}
                    </section>

                    {/* Tabla para computadores */}
                    <div className="hidden overflow-x-auto rounded-2xl border bg-white xl:block">
                        <table className="w-full text-left">
                            <thead className="border-b bg-gray-50">
                                <tr>
                                    <th scope="col" className="p-5">Usuario</th>
                                    <th scope="col" className="p-5">Email</th>
                                    <th scope="col" className="p-5">Rol</th>
                                    <th scope="col" className="p-5">Registro</th>
                                </tr>
                            </thead>
                            <tbody>
                                {users.map((user) => (
                                    <tr key={user.id} className="border-b hover:bg-gray-50">
                                        <td className="p-5 font-medium [overflow-wrap:anywhere]">{user.name || "Sin nombre"}</td>
                                        <td className="p-5 text-gray-500 [overflow-wrap:anywhere]">{user.email}</td>
                                        <td className="p-5"><Role role={user.role} /></td>
                                        <td className="p-5 text-gray-500">{new Date(user.createdAt).toLocaleDateString("es-CO")}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </>
            )}
        </div>
    );
}

// Indicador visual: no modifica los permisos del usuario.
function Role({ role }: { role: string }) {
    return (
        <span className={`inline-block rounded-full px-3 py-1 text-xs font-medium ${role === "ADMIN" ? "bg-black text-white" : "bg-gray-100 text-gray-700"}`}>
            {role}
        </span>
    );
}