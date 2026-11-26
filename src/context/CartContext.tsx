import {
    createContext,
    useContext,
    useState,
    ReactNode,
    useEffect,
} from "react";

// ==========================================
// TIPO DE PRODUCTO DEL CARRITO
// ==========================================

type CartItem = {
    id: number;
    quantity: number;

    product: {
        id: number;
        name: string;
        price: number;
        imageUrl?: string | null;
    };

    // Información de la variante seleccionada.
    variant: {
        id: number;
        size: string;
        color: string;
        stock: number;
    } | null;
};

// ==========================================
// TIPO DEL CONTEXTO
// ==========================================

type CartContextType = {

    isOpen: boolean;
    cartItems: CartItem[];
    totalPrice: number;

    openCart: () => void;
    closeCart: () => void;
    refreshCart: () => Promise<void>;
};

// ==========================================
// CREAR CONTEXTO
// ==========================================

const CartContext = createContext<CartContextType>(
    {} as CartContextType
);

// ==========================================
// PROVEEDOR DEL CARRITO
// ==========================================

export function CartProvider({
    children,
}: {
    children: ReactNode;
}) {

    // Estado del carrito.
    const [isOpen, setIsOpen] = useState(false);

    const [cartItems, setCartItems] =
        useState<CartItem[]>([]);

    const [totalPrice, setTotalPrice] = useState(0);

    // Abrir carrito.
    const openCart = () => setIsOpen(true);

    // Cerrar carrito.
    const closeCart = () => setIsOpen(false);

    // ==========================================
    // REFRESCAR CARRITO
    // ==========================================

    const refreshCart = async () => {

        const token = localStorage.getItem("token");

        // Usuario no logueado.
        if (!token) {
            setCartItems([]);
            setTotalPrice(0);
            return;
        }

        const res = await fetch("/api/cart", {
            method: "GET",
            cache: "no-store",

            headers: {
                Authorization: `Bearer ${token}`,
            },
        });

        const data = await res.json();

        // Comprobar que la API respondió correctamente.
        if (!res.ok || !Array.isArray(data)) {
            setCartItems([]);
            setTotalPrice(0);
            return;
        }

        // Guardar los productos del carrito.
        const items: CartItem[] = data;

        setCartItems(items);

        // Calcular el precio total.
        const calculatedTotal = items.reduce(
            (acc, item) => {
                return acc + (
                    item.product.price * item.quantity
                );
            },
            0
        );

        setTotalPrice(calculatedTotal);
    };

    // ==========================================
    // CARGAR CARRITO AL INICIAR LA APP
    // ==========================================

    useEffect(() => {
        refreshCart();
    }, []);

    // ==========================================
    // COMPARTIR CONTEXTO
    // ==========================================

    return (
        <CartContext.Provider
            value={{
                isOpen,
                openCart,
                closeCart,
                cartItems,
                totalPrice,
                refreshCart,
            }}
        >
            {children}
        </CartContext.Provider>
    );
}

// Hook personalizado para utilizar el carrito.
export const useCart = () => useContext(CartContext);