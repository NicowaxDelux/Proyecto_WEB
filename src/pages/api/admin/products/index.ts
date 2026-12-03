
import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "../../../../lib/prisma";
import { verifyToken } from "../../../../middleware/auth";
import { isAdmin } from "../../../../middleware/isAdmin";
import { validateProductImages } from "../../../../lib/productImages";

const VALID_GENDERS = [
  "HOMBRE",
  "MUJER",
  "NIÑOS",
  "UNISEX",
];

const VALID_CATEGORIES = [
  "CAMISETAS",
  "CAMISAS",
  "SACOS",
  "SUDADERAS",
  "PANTALONES",
  "OTRA",
];

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  // GET: consultar productos.
  if (req.method === "GET") {
    try {
      const products = await prisma.product.findMany({
        orderBy: { createdAt: "desc" },

        include: {
          variants: {
            orderBy: [
              { size: "asc" },
              { color: "asc" },
            ],
          },

          // NUEVO: galería de imágenes.
          images: {
            orderBy: [
              { position: "asc" },
              { id: "asc" },
            ],
          },
        },
      });

      return res.status(200).json(products);
    } catch (error) {
      console.error("Error obteniendo productos:", error);

      return res.status(500).json({
        message: "Error obteniendo productos",
      });
    }
  }

  // Las operaciones de escritura requieren autenticación.
  const auth = verifyToken(req, res);
  if (auth !== true) return;

  const admin = isAdmin(req, res);
  if (admin !== true) return;

  // POST: crear producto, variantes e imágenes.
  if (req.method === "POST") {
    try {
      const {
        name,
        description,
        price,
        imageUrl,
        gender,
        category,
        sizes,
        colors,

        // NUEVO: imágenes adicionales.
        // Si el formulario antiguo no las envía,
        // utilizamos un arreglo vacío.
        images = [],
      } = req.body ?? {};

      // ==========================================
      // VALIDACIÓN DE DATOS PRINCIPALES
      // ==========================================

      if (typeof name !== "string" || !name.trim()) {
        return res.status(400).json({
          message: "El nombre es obligatorio",
        });
      }

      const numericPrice = Number(price);

      if (
        price === undefined ||
        price === null ||
        price === "" ||
        !Number.isFinite(numericPrice) ||
        numericPrice <= 0
      ) {
        return res.status(400).json({
          message: "El precio debe ser mayor a 0",
        });
      }

      // Validar clasificación.
      if (!VALID_GENDERS.includes(gender)) {
        return res.status(400).json({
          message: "Selecciona un género válido",
        });
      }

      if (!VALID_CATEGORIES.includes(category)) {
        return res.status(400).json({
          message: "Selecciona una categoría válida",
        });
      }

      // ==========================================
      // VALIDACIÓN DE TALLAS Y COLORES
      // ==========================================

      if (
        !Array.isArray(sizes) ||
        !Array.isArray(colors) ||
        sizes.length === 0 ||
        colors.length === 0
      ) {
        return res.status(400).json({
          message: "Debes agregar al menos una talla y un color",
        });
      }

      if (sizes.length > 50 || colors.length > 50) {
        return res.status(400).json({
          message: "Puedes agregar hasta 50 tallas y 50 colores",
        });
      }

      const validOptions = (options: unknown[]): boolean =>
        options.every(
          (option) =>
            typeof option === "string" &&
            option.trim().length > 0 &&
            option.trim().length <= 50
        );

      if (!validOptions(sizes) || !validOptions(colors)) {
        return res.status(400).json({
          message: "Las tallas y los colores deben ser textos válidos",
        });
      }

      // Limpiar espacios y eliminar duplicados.
      const cleanOptions = (options: string[]): string[] => {
        const unique = new Map<string, string>();

        for (const option of options) {
          const cleaned = option.trim();
          const key = cleaned.toLocaleLowerCase();

          if (!unique.has(key)) {
            unique.set(key, cleaned);
          }
        }

        return Array.from(unique.values());
      };

      const cleanSizes = cleanOptions(sizes as string[]);
      const cleanColors = cleanOptions(colors as string[]);

      if (cleanSizes.length * cleanColors.length > 500) {
        return res.status(400).json({
          message: "El producto no puede tener más de 500 combinaciones",
        });
      }

      // ==========================================
      // NUEVO: VALIDACIÓN DE IMÁGENES
      // ==========================================

      const imageValidation = validateProductImages(
        images,
        cleanColors
      );

      if (imageValidation.ok === false) {
        return res.status(400).json({
          message: imageValidation.message,
        });
      }

      // Conservamos la creación original de variantes.
      const variants = cleanSizes.flatMap((size) =>
        cleanColors.map((color) => ({
          size,
          color,
          stock: 0,
        }))
      );

      // ==========================================
      // CREAR PRODUCTO, VARIANTES E IMÁGENES
      // ==========================================

      // Todo se guarda dentro de una misma transacción.
      const product = await prisma.$transaction(async (tx) => {
        const newProduct = await tx.product.create({
          data: {
            name: name.trim(),

            description:
              typeof description === "string"
                ? description.trim() || null
                : null,

            price: numericPrice,
            stock: 0,

            // Conservamos la imagen principal.
            imageUrl:
              typeof imageUrl === "string"
                ? imageUrl.trim() || null
                : null,

            gender,
            category,
          },
        });

        // Crear variantes del producto.
        await tx.productVariant.createMany({
          data: variants.map((variant) => ({
            productId: newProduct.id,
            size: variant.size,
            color: variant.color,
            stock: variant.stock,
          })),
        });

        // NUEVO: guardar imágenes adicionales.
        if (imageValidation.images.length > 0) {
          await tx.productImage.createMany({
            data: imageValidation.images.map((image) => ({
              productId: newProduct.id,
              imageUrl: image.imageUrl,
              color: image.color,
              position: image.position,
            })),
          });
        }

        // Devolvemos el producto completo.
        return tx.product.findUniqueOrThrow({
          where: { id: newProduct.id },

          include: {
            variants: true,

            images: {
              orderBy: [
                { position: "asc" },
                { id: "asc" },
              ],
            },
          },
        });
      });

      return res.status(201).json({
        message: "Producto y variantes creados correctamente",
        product,
      });
    } catch (error) {
      console.error("Error creando producto:", error);

      return res.status(500).json({
        message: "Error creando el producto y sus variantes",
      });
    }
  }

  res.setHeader("Allow", ["GET", "POST"]);

  return res.status(405).json({
    message: "Método no soportado",
  });
}