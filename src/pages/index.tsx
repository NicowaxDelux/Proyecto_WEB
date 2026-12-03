import { useEffect, useMemo, useState } from "react";
import Navbar from "../components/Navbar";
import Hero from "../components/Hero";
import ProductCard, { type ProductImage } from "../components/ProductCard";
import toast from "react-hot-toast";
import { useCart } from "../context/CartContext";
import Footer from "../components/Footer";
import { FiSearch, FiRefreshCcw } from "react-icons/fi";

type ProductVariant = {
  id: number;
  size: string;
  color: string;
  stock: number;
};

type Product = {
  id: number;
  name: string;
  description?: string | null;
  price: number;
  imageUrl?: string | null;
  gender?: string | null;
  category?: string | null;
  variants: ProductVariant[];
  // Galería opcional para mantener compatibilidad con productos anteriores.
  images?: ProductImage[];
};

// Opciones visibles de público. Los valores coinciden con las APIs.
const AUDIENCES = [
  { value: "TODOS", label: "Todos" },
  { value: "HOMBRE", label: "Hombre" },
  { value: "MUJER", label: "Mujer" },
  { value: "NIÑOS", label: "Niños" },
  { value: "UNISEX", label: "Unisex" },
];

export default function Home() {
  const [products, setProducts] = useState<Product[]>([]);

  // Estados de los filtros: conservamos la lógica original.
  const [search, setSearch] = useState("");
  const [selectedGender, setSelectedGender] = useState("TODOS");
  const [selectedCategory, setSelectedCategory] = useState("TODAS");

  const { openCart, refreshCart } = useCart();

  // Carga los productos desde la API.
  useEffect(() => {
    let cancelled = false;

    const loadProducts = async () => {
      try {
        const res = await fetch("/api/products", {
          cache: "no-store",
        });

        if (!res.ok) {
          throw new Error(`Error al consultar productos: ${res.status}`);
        }

        const data = await res.json();

        if (!Array.isArray(data)) {
          throw new Error("La API no devolvió una lista de productos");
        }

        if (!cancelled) {
          setProducts(data);
        }
      } catch (error) {
        console.error("Error cargando productos:", error);

        if (!cancelled) {
          toast.error("No se pudieron cargar los productos");
        }
      }
    };

    void loadProducts();

    return () => {
      cancelled = true;
    };
  }, []);

  // Normaliza textos para comparar sin distinguir mayúsculas ni tildes.
  const normalizeText = (value: string) => {
    return value
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim();
  };

  // Aplica los filtros y la búsqueda sin consultar nuevamente la API.
  const filteredProducts = useMemo(() => {
    const normalizedSearch = normalizeText(search);

    return products.filter((product) => {
      const matchesGender =
        selectedGender === "TODOS" ||
        product.gender === selectedGender;

      const matchesCategory =
        selectedCategory === "TODAS" ||
        product.category === selectedCategory;

      const searchableText = normalizeText(
        [
          product.name,
          product.description ?? "",
          product.gender ?? "",
          product.category ?? "",
        ].join(" ")
      );

      const matchesSearch =
        normalizedSearch === "" ||
        searchableText.includes(normalizedSearch);

      return matchesGender && matchesCategory && matchesSearch;
    });
  }, [products, search, selectedGender, selectedCategory]);

  // Limpia todos los filtros.
  const clearFilters = () => {
    setSearch("");
    setSelectedGender("TODOS");
    setSelectedCategory("TODAS");
  };

  // Agrega un producto al carrito: sin cambios en la lógica de compra.
  const addToCart = async (
    productId: number,
    variantId: number
  ): Promise<void> => {
    const token = localStorage.getItem("token");

    if (!token) {
      toast.error("Inicia sesión para agregar productos al carrito");
      return;
    }

    try {
      const res = await fetch("/api/cart/add", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          productId,
          variantId,
          quantity: 1,
        }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        console.error("Error agregando al carrito:", res.status, data);

        toast.error(
          data?.message ||
            data?.error ||
            "No se pudo agregar el producto al carrito"
        );

        return;
      }

      await refreshCart();
      openCart();

      toast.success("Producto agregado al carrito 🛒");
    } catch (error) {
      console.error("Error de conexión con el carrito:", error);
      toast.error("No se pudo conectar con el carrito");
    }
  };

  return (
    <div>
      <Navbar />
      <Hero />

      {/* CATÁLOGO: los cambios visuales se limitan a esta sección. */}
      <section id="productos" className="bg-[#F8F6F2] px-4 py-10 md:px-12 md:py-16">
        {/* Encabezado editorial con las fuentes disponibles en Tailwind. */}
        <div className="mb-8 text-center md:mb-10">
          <p className="text-xs font-medium uppercase tracking-[0.25em] text-[#6B645C] sm:text-sm">
            Nuestra colección
          </p>
          <h2 className="mt-3 font-serif text-3xl font-normal text-[#111111] sm:text-4xl md:text-5xl">
            Encuentra tu estilo
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-[#414141] md:text-base">
            Diferentes estilos. Diferentes generaciones. Una misma esencia.
          </p>
          <div aria-hidden="true" className="mx-auto mt-5 h-px w-10 bg-[#8A8278]" />
        </div>

        {/* Buscador y filtros: mismo estado, nueva presentación. */}
        <div className="mb-8 space-y-5 rounded-2xl border border-[#E8E1D6] bg-white p-4 shadow-sm md:p-6">
          {/* Público: botones accesibles que incluyen ropa infantil. */}
          <div role="group" aria-labelledby="audience-label">
            <p id="audience-label" className="mb-3 text-sm font-medium text-[#414141]">
              Público
            </p>
            <div className="flex flex-wrap gap-2 sm:gap-3">
              {AUDIENCES.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={selectedGender === value}
                  onClick={() => setSelectedGender(value)}
                  className={`min-h-[44px] rounded-lg border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#414141] sm:px-6 ${
                    selectedGender === value
                      ? "border-[#111111] bg-[#111111] text-white"
                      : "border-[#E8E1D6] bg-white text-[#414141] hover:border-[#8A8278] hover:bg-[#F8F6F2]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Buscador y categoría: una columna en móvil, dos en escritorio. */}
          <div className="grid grid-cols-1 gap-4 border-t border-[#E8E1D6] pt-5 sm:grid-cols-2">
            <div>
              <label htmlFor="product-search" className="mb-2 block text-sm font-medium text-[#414141]">
                Buscar productos
              </label>
              <div className="relative">
                <FiSearch aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#8A8278]" size={19} />
                <input
                  id="product-search"
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="¿Qué estás buscando?"
                  className="min-h-[48px] w-full rounded-xl border border-[#E8E1D6] bg-white py-3 pl-12 pr-4 text-sm outline-none focus:border-[#111111] focus:ring-1 focus:ring-[#111111]"
                />
              </div>
            </div>
            <div>
              <label htmlFor="category-filter" className="mb-2 block text-sm font-medium text-[#414141]">
                Categoría
              </label>
              <select
                id="category-filter"
                value={selectedCategory}
                onChange={(event) => setSelectedCategory(event.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-[#E8E1D6] bg-white p-3 text-sm outline-none focus:border-[#111111] focus:ring-1 focus:ring-[#111111]"
              >
                <option value="TODAS">Todas las categorías</option>
                <option value="CAMISETAS">Camisetas</option>
                <option value="CAMISAS">Camisas</option>
                <option value="SACOS">Sacos</option>
                <option value="SUDADERAS">Sudaderas</option>
                <option value="PANTALONES">Pantalones</option>
                <option value="OTRA">Otra</option>
              </select>
            </div>
          </div>

          {/* Resultados y limpiar: conservamos el contador original. */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E8E1D6] pt-4">
            <p aria-live="polite" className="text-sm text-[#414141]">
              {filteredProducts.length}{" "}
              {filteredProducts.length === 1
                ? "producto encontrado"
                : "productos encontrados"}
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#E8E1D6] px-4 py-2 text-sm font-medium text-[#414141] transition-colors hover:border-[#111111] hover:bg-[#111111] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <FiRefreshCcw aria-hidden="true" size={15} />
              Limpiar filtros
            </button>
          </div>
        </div>

        {/* Productos filtrados: mantenemos ProductCard y sus propiedades. */}
        {filteredProducts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#8A8278] bg-white px-5 py-12 text-center">
            <FiSearch aria-hidden="true" size={28} className="mx-auto mb-4 text-[#8A8278]" />
            <h3 className="text-xl font-semibold">
              No encontramos productos
            </h3>
            <p className="mt-2 text-[#414141]">
              Prueba con otra búsqueda o modifica los filtros.
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="mt-5 rounded-xl bg-black px-6 py-3 text-white transition hover:bg-gray-800"
            >
              Ver todos los productos
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                addToCart={addToCart}
              />
            ))}
          </div>
        )}
      </section>

      {/* FOOTER DINÁMICO: sin modificaciones. */}
      <Footer />
    </div>
  );
}
