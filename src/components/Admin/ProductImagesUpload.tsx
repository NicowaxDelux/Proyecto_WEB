import { CldUploadWidget } from "next-cloudinary";
import toast from "react-hot-toast";
import type { Dispatch, SetStateAction } from "react";

export type GalleryImage = { imageUrl: string; color: string | null };
const colorKey = (color: string) => color.trim().toLowerCase();

// Excluye fotografías de colores retirados del formulario.
// Conserva fotografías generales y el orden de la galería.
export function filterGallery(images: GalleryImage[], colors: string[]) {
  const keys = new Set(colors.map(colorKey));
  return images.filter(image => !image.color || keys.has(colorKey(image.color)));
}

type Props = {
  colors: string[];
  images: GalleryImage[];
  onChange: Dispatch<SetStateAction<GalleryImage[]>>;
  disabled?: boolean;
};

export default function ProductImagesUpload({ colors, images, onChange, disabled }: Props) {
  // Una sección por color, independientemente de cuántas tallas existan.
  const uniqueColors = Array.from(new Map(colors.filter(c => c.trim()).map(c => [colorKey(c), c.trim()])).values());
  const groups: (string | null)[] = [...uniqueColors];
  if (images.some(image => !image.color)) groups.push(null);
  const visibleImages = filterGallery(images, colors);

  return (
    <section className="mb-6 space-y-4 rounded-xl border border-[#E8E1D6] bg-white p-3 sm:p-5">
      <div>
        <h3 className="text-lg font-semibold">Fotografías por color</h3>
        <p className="mt-1 text-sm text-gray-500">Sube fotos reales de cada color. Son opcionales y se guardan al guardar el producto.</p>
        <p className="mt-1 text-xs text-gray-500">{visibleImages.length} de 50 imágenes adicionales.</p>
      </div>
      {!uniqueColors.length && <p className="text-sm text-gray-500">Agrega un color para subir su fotografía.</p>}
      {groups.map(color => {
        const matches = images.map((image, index) => ({ image, index })).filter(({ image }) => color === null ? !image.color : !!image.color && colorKey(image.color) === colorKey(color));
        return (
          <div key={color === null ? "general" : `color-${colorKey(color)}`} className="rounded-xl border bg-gray-50 p-3 sm:p-4">
            <h4 className="mb-3 font-medium [overflow-wrap:anywhere]">{color ?? "Fotografías generales"}</h4>
            {matches.map(({ image, index }) => (
              <div key={`${image.imageUrl}-${index}`} className="mb-3 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
                <img src={image.imageUrl} alt={`Fotografía ${color ?? "general"}`} className="h-24 w-24 rounded-lg bg-white object-contain" />
                <button type="button" disabled={disabled} onClick={() => onChange(current => current.filter((_, i) => i !== index))} className="min-h-[44px] w-full rounded-lg border border-red-200 px-3 py-2 sm:w-auto text-sm text-red-600 disabled:opacity-50">Quitar fotografía</button>
              </div>
            ))}
            {color !== null && (
              <CldUploadWidget uploadPreset="Tienda_productos" options={{ multiple: false, resourceType: "image" }} onSuccess={result => {
                const info = result.info;
                if (!info || typeof info !== "object" || !("secure_url" in info) || typeof info.secure_url !== "string") return;
                const imageUrl = info.secure_url;
                // Reemplaza la foto del color; conserva las demás.
                onChange(current => {
                  const first = current.findIndex(image => image.color && colorKey(image.color) === colorKey(color));
                  if (first < 0) return current.length >= 50 ? current : [...current, { imageUrl, color }];
                  return current.map((image, index) => index === first ? { imageUrl, color } : image).filter((image, index, all) => all.findIndex(other => other.imageUrl === image.imageUrl && other.color === image.color) === index);
                });
                toast.success("Fotografía recibida. Recuerda guardar el producto.");
              }}>
                {({ open }) => <button type="button" disabled={disabled || (!matches.length && images.length >= 50)} onClick={() => open()} className="min-h-[44px] w-full rounded-lg border border-black bg-white px-4 py-2 sm:w-auto text-sm hover:bg-black hover:text-white disabled:opacity-50">{matches.length ? "Cambiar fotografía principal del color" : "Subir fotografía"}</button>}
              </CldUploadWidget>
            )}
          </div>
        );
      })}
    </section>
  );
}
