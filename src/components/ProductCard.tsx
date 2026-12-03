import { useState } from "react";
import { motion } from "framer-motion";
import { FiChevronLeft, FiChevronRight } from "react-icons/fi";


// ==========================================
// TIPOS DE DATOS
// ==========================================

type ProductVariant = {
  id: number;
  size: string;
  color: string;
  stock: number;
};

export type ProductImage = {
  id: number;
  imageUrl: string;
  color: string | null;
  position: number;
};
type Product = {
  id: number;
  name: string;
  price: number;
  imageUrl?: string | null;
  variants?: ProductVariant[];
  images?: ProductImage[];
};
type ProductCardProps = {
  product: Product;
  addToCart: (productId: number, variantId: number) => Promise<void>;
};

// ==========================================
// FUNCIONES AUXILIARES
// ==========================================

const normalize = (color: string) => color.trim().toLowerCase();

export default function ProductCard({ product, addToCart }: ProductCardProps) {

  // ==========================================
  // ESTADOS Y VARIANTES DISPONIBLES
  // ==========================================

  const availableVariants = (product.variants ?? []).filter(v => v.stock > 0);
  const [selectedSize, setSelectedSize] = useState(availableVariants[0]?.size ?? "");
  const [selectedColor, setSelectedColor] = useState(availableVariants[0]?.color ?? "");
  const [photoKey, setPhotoKey] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);


  // ==========================================
  // GALERÍA DE FOTOGRAFÍAS
  // ==========================================

  // La portada se conserva como foto general, salvo si ya está en la galería.
  const photos = [...(product.images ?? [])]
    .filter(image => Boolean(image.imageUrl?.trim()))
    .sort((a, b) => a.position - b.position || a.id - b.id)
    .map(image => ({ key: String(image.id), url: image.imageUrl, color: image.color }));
  if (product.imageUrl && !photos.some(photo => photo.url === product.imageUrl)) {
    photos.unshift({ key: "cover", url: product.imageUrl, color: null });
  }
  if (!photos.length) {
    photos.push({ key: "placeholder", url: "/placeholder.png", color: null });
  }


  // ==========================================
  // TALLAS, COLORES E INVENTARIO
  // ==========================================

  const sizes = Array.from(new Set(availableVariants.map(v => v.size)));
  const availableColors = Array.from(new Set(availableVariants.filter(v => v.size === selectedSize).map(v => v.color)));
  // Incluimos el color visualizado aunque no tenga stock para esta talla.
  const colorOptions = Array.from(new Set([...availableColors, ...(selectedColor ? [selectedColor] : [])]));
  const selectedVariant = availableVariants.find(v => v.size === selectedSize && v.color === selectedColor);
  const hasStock = availableVariants.length > 0;


  // ==========================================
  // FOTOGRAFÍA ACTIVA
  // ==========================================

  // Si no hay una fotografía del color, preferimos una foto general.
  // Nunca mostramos otra foto de color como si fuera la seleccionada.
  const matchingPhoto = (color: string) => photos.find(p => p.color && normalize(p.color) === normalize(color));
  const generalPhoto = photos.find(p => !p.color);
  const activePhoto = photos.find(p => p.key === photoKey) ?? matchingPhoto(selectedColor) ?? generalPhoto;
  const activeIndex = activePhoto ? photos.findIndex(p => p.key === activePhoto.key) : -1;
  const displayedUrl = activePhoto?.url ?? "/placeholder.png";


  // ==========================================
  // EVENTOS DEL CARRUSEL Y SELECTORES
  // ==========================================

  function selectColor(color: string) {
    setSelectedColor(color);
    setPhotoKey(matchingPhoto(color)?.key ?? generalPhoto?.key ?? null);
    setFailedUrl(null);
  }
  function handleSizeChange(size: string) {
    setSelectedSize(size);
    // Conservamos el color cuando exista para la nueva talla.
    const variant = availableVariants.find(v => v.size === size && v.color === selectedColor)
      ?? availableVariants.find(v => v.size === size);
    selectColor(variant?.color ?? "");
  }
  function showPhoto(index: number) {
    const photo = photos[(index + photos.length) % photos.length];
    setPhotoKey(photo.key);
    setFailedUrl(null);
    if (photo.color) {
      // No cambiamos la talla silenciosamente al recorrer fotografías.
      const variant = (product.variants ?? []).find(v => normalize(v.color) === normalize(photo.color!));
      const exact = availableVariants.find(v => v.size === selectedSize && normalize(v.color) === normalize(photo.color!));
      setSelectedColor(exact?.color ?? variant?.color ?? photo.color);
    }
  }


  // ==========================================
  // INTERFAZ DEL PRODUCTO
  // ==========================================

  return (
    <motion.div
      whileHover={{ y: 5 }}
      className="overflow-hidden rounded-2xl bg-white shadow-md transition-shadow hover:shadow-xl"
    >
      {/* Carrusel: mismas dimensiones y ajuste de imagen que la tarjeta original. */}
      <div className="relative flex h-64 w-full items-center justify-center overflow-hidden bg-white p-1 md:h-80">
        {failedUrl === displayedUrl || !activePhoto ? (
          <p className="px-12 text-center text-sm text-gray-500">{!activePhoto ? "Sin fotografía para este color" : "Imagen no disponible"}</p>
        ) : (
          <img
            src={displayedUrl}
            alt={`${product.name}${activePhoto.color ? ` - ${activePhoto.color}` : " - imagen general"}`}
            className="h-full w-full object-contain"
            loading="lazy"
            onError={() => setFailedUrl(displayedUrl)}
          />
        )}
        {photos.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Fotografía anterior"
              onClick={() => showPhoto(activeIndex < 0 ? photos.length - 1 : activeIndex - 1)}
              className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-gray-200 bg-white/95 text-black shadow focus-visible:ring-2 focus-visible:ring-black"
            ><FiChevronLeft size={22} /></button>
            <button
              type="button"
              aria-label="Fotografía siguiente"
              onClick={() => showPhoto(activeIndex + 1)}
              className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-gray-200 bg-white/95 text-black shadow focus-visible:ring-2 focus-visible:ring-black"
            ><FiChevronRight size={22} /></button>
            {activeIndex >= 0 && <span className="absolute right-3 top-3 rounded-full bg-black/75 px-2 py-1 text-xs text-white">{activeIndex + 1} / {photos.length}</span>}
          </>
        )}
      </div>
      {photos.length > 1 && (
        <div
          className="flex flex-wrap justify-center gap-1 px-3 py-1"
          aria-label="Fotografías del producto"
        >
          {photos.map((photo, index) => (
            <button
              key={photo.key}
              type="button"
              aria-label={`Ver fotografía ${index + 1}${photo.color ? `, ${photo.color}` : ", general"}`}
              aria-current={activeIndex === index ? "true" : undefined}
              onClick={() => showPhoto(index)}
              className="flex h-7 w-7 items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-black"
            >
              <span className={`h-2 w-2 rounded-full ${activeIndex === index ? "bg-black" : "bg-gray-300"}`} />
            </button>
          ))}
        </div>
      )}
      {activePhoto?.color && <p
        className="text-center text-xs text-gray-500"
        aria-live="polite"
      >Fotografía: {activePhoto.color}</p>}
      {selectedColor && !matchingPhoto(selectedColor) && activePhoto && !activePhoto.color && <p className="px-3 text-center text-xs text-gray-500">Imagen general · Sin foto específica de {selectedColor}</p>}
      <div className="p-4">
        <h2 className="text-lg font-semibold text-gray-900">{product.name}</h2>
        <p className="mt-1 text-lg font-bold text-gray-800">{Number(product.price).toLocaleString("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 })}</p>
        {hasStock && (
          <div className="mt-4 space-y-3">
            <div>
              <label
                htmlFor={`size-${product.id}`}
                className="mb-1 block text-sm font-medium text-gray-700"
              >Talla</label>
              <select
                id={`size-${product.id}`}
                value={selectedSize}
                onChange={event => handleSizeChange(event.target.value)}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-black focus:outline-none"
              >
                {sizes.map(size => <option
                  key={size}
                  value={size}
                >{size}</option>)}
              </select>
            </div>
            <div>
              <label
                htmlFor={`color-${product.id}`}
                className="mb-1 block text-sm font-medium text-gray-700"
              >Color</label>
              <select
                id={`color-${product.id}`}
                value={selectedColor}
                onChange={event => selectColor(event.target.value)}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-black focus:outline-none"
              >
                {colorOptions.map(color => <option
                  key={color}
                  value={color}
                >{color}{!availableColors.includes(color) ? " (agotado en esta talla)" : ""}</option>)}
              </select>
            </div>
            <p
              className="text-sm text-gray-500"
              aria-live="polite"
            >{selectedVariant ? `${selectedVariant.stock} unidades disponibles` : "Color no disponible en esta talla"}</p>
          </div>
        )}
        {/* Solo enviamos el ID de la combinación exacta, nunca el ID de una imagen. */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          disabled={!selectedVariant || adding}
          onClick={async () => {
          if (!selectedVariant || adding) return;
          setAdding(true);
          try {
            await addToCart(product.id, selectedVariant.id);
          } finally {
            setAdding(false);
          }
        }}
          className="mt-4 w-full rounded-lg bg-black py-3 font-medium text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600"
        >
          {adding ? "Agregando..." : !hasStock ? "Agotado" : selectedVariant ? "Agregar al carrito" : "No disponible en esta talla"}
        </motion.button>
      </div>
    </motion.div>
  );
}