import { CldUploadWidget } from "next-cloudinary";
import { toast } from "react-hot-toast";

// ==========================================
// PROPIEDADES DEL COMPONENTE
// ==========================================

type SettingsImageUploadProps = {
    label: string;
    description: string;
    imageUrl: string;
    onChange: (url: string) => void;
    previewClassName?: string;
};

export default function SettingsImageUpload({
    label,
    description,
    imageUrl,
    onChange,
    previewClassName = "h-40 w-full object-contain",
}: SettingsImageUploadProps) {
    return (
        <div className="min-w-0">
            <p className="mb-2 text-sm font-medium text-gray-700">
                {label}
            </p>

            {/* Conservamos el preset y la carga de Cloudinary. */}
            <CldUploadWidget
                uploadPreset="Tienda_productos"
                onSuccess={(result) => {
                    const info = result.info;

                    if (info && typeof info === "object" &&
                        "secure_url" in info && typeof info.secure_url === "string" && info.secure_url) {
                        // La URL se guarda temporalmente hasta guardar el formulario.
                        onChange(info.secure_url);
                        toast.success("Imagen subida correctamente");
                    }
                }}
            >
                {({ open }) => (
                    <div className="min-w-0 rounded-xl border border-dashed border-gray-300 p-3 transition hover:border-black sm:p-4">
                        {imageUrl ? (
                            <div className="text-center">
                                {/* Vista previa adaptable */}
                                <img
                                    src={imageUrl}
                                    alt={label}
                                    className={`mx-auto max-w-full rounded-lg ${previewClassName}`}
                                />

                                {/* Acciones táctiles */}
                                <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-center">
                                    <button
                                        type="button"
                                        onClick={() => open()}
                                        className="min-h-[44px] w-full rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-black sm:w-auto"
                                    >
                                        Cambiar imagen
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => onChange("")}
                                        className="min-h-[44px] w-full rounded-lg border border-red-200 px-4 py-2 text-sm text-red-600 hover:text-red-700 sm:w-auto"
                                    >
                                        Quitar
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <button
                                type="button"
                                onClick={() => open()}
                                className="w-full py-6 text-center sm:py-8"
                            >
                                <span className="mb-3 block text-3xl">📷</span>
                                <span className="block font-medium text-gray-800">Subir imagen</span>
                                <span className="mt-1 block text-xs text-gray-500">PNG, JPG o WEBP</span>
                            </button>
                        )}
                    </div>
                )}
            </CldUploadWidget>

            <p className="mt-2 text-xs text-gray-500">{description}</p>
        </div>
    );
}