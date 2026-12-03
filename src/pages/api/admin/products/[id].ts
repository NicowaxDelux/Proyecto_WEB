
import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "../../../../lib/prisma";
import { verifyToken } from "../../../../middleware/auth";
import { isAdmin } from "../../../../middleware/isAdmin";

// NUEVO: validación de imágenes.
import {
  validateProductImages,
  type ProductImageInput,
} from "../../../../lib/productImages";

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
  // Solo permitimos editar o eliminar productos.
  if (req.method !== "PUT" && req.method !== "DELETE") {
    res.setHeader("Allow", ["PUT", "DELETE"]);

    return res.status(405).json({
      message: "Método no permitido",
    });
  }

  // Verificamos autenticación y permisos.
  const auth = verifyToken(req, res);
  if (auth !== true) return;

  const admin = isAdmin(req, res);
  if (admin !== true) return;

  // Validamos el ID del producto.
  const rawId = req.query.id;

  const productId = Number(
    Array.isArray(rawId) ? rawId[0] : rawId
  );

  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({
      message: "El identificador del producto no es válido",
    });
  }

  try {
    // ==========================================
    // ELIMINAR PRODUCTO
    // ==========================================

    if (req.method === "DELETE") {
      try {
        // Las imágenes relacionadas se eliminan
        // automáticamente de MySQL mediante onDelete: Cascade.
        await prisma.product.delete({
          where: { id: productId },
        });

        return res.status(200).json({
          message: "Producto eliminado correctamente",
        });
      } catch (error: any) {
        if (error?.code === "P2003" || error?.code === "P2014") {
          return res.status(409).json({
            message:
              "No se puede eliminar el producto porque tiene registros relacionados.",
          });
        }

        if (error?.code === "P2025") {
          return res.status(404).json({
            message: "El producto no existe",
          });
        }

        throw error;
      }
    }

    // ==========================================
    // DATOS RECIBIDOS DEL FORMULARIO
    // ==========================================

    const {
      name,
      description,
      price,
      imageUrl,
      gender,
      category,
      variants,

      // NUEVO: galería de imágenes.
      images,
    } = req.body ?? {};

    // Validamos nombre y precio.
    if (
      typeof name !== "string" ||
      !name.trim() ||
      price === "" ||
      price === undefined ||
      price === null ||
      !Number.isFinite(Number(price)) ||
      Number(price) < 0
    ) {
      return res.status(400).json({
        message: "El nombre y un precio válido son obligatorios",
      });
    }

    // Validamos descripción.
    if (
      description !== undefined &&
      description !== null &&
      typeof description !== "string"
    ) {
      return res.status(400).json({
        message: "La descripción no es válida",
      });
    }

    // Validamos la imagen principal.
    if (
      imageUrl !== undefined &&
      imageUrl !== null &&
      typeof imageUrl !== "string"
    ) {
      return res.status(400).json({
        message: "La URL de imagen no es válida",
      });
    }

    // Validamos clasificación.
    if (!VALID_GENDERS.includes(gender)) {
      return res.status(400).json({
        message: "Selecciona un público válido",
      });
    }

    if (!VALID_CATEGORIES.includes(category)) {
      return res.status(400).json({
        message: "Selecciona una categoría válida",
      });
    }

    // Validamos la lista de variantes.
    if (variants !== undefined && !Array.isArray(variants)) {
      return res.status(400).json({
        message: "La lista de variantes no es válida",
      });
    }

    // Buscamos el producto actual.
    const currentProduct = await prisma.product.findUnique({
      where: { id: productId },
      include: { variants: true },
    });

    if (!currentProduct) {
      return res.status(404).json({
        message: "El producto no existe",
      });
    }

    // ==========================================
    // VALIDACIÓN DE VARIANTES
    // ==========================================

    const normalizedVariants: Array<{
      id?: number;
      size: string;
      color: string;
      stock: number;
    }> = [];

    const combinations = new Set<string>();
    const ids = new Set<number>();

    for (const item of variants ?? []) {
      // Evitamos elementos nulos o estructuras inválidas.
      if (!item || typeof item !== "object") {
        return res.status(400).json({
          message: "Una variante no es válida.",
        });
      }

      const size =
        typeof item.size === "string" ? item.size.trim() : "";

      const color =
        typeof item.color === "string" ? item.color.trim() : "";

      const stock = Number(item.stock);

      if (
        !size ||
        !color ||
        !Number.isInteger(stock) ||
        stock < 0
      ) {
        return res.status(400).json({
          message:
            "Cada variante debe tener talla, color y stock entero mayor o igual a cero.",
        });
      }

      // Evitamos combinaciones repetidas.
      const key = `${size.toLowerCase()}::${color.toLowerCase()}`;

      if (combinations.has(key)) {
        return res.status(400).json({
          message: `La combinación ${size} / ${color} está repetida.`,
        });
      }

      combinations.add(key);

      let id: number | undefined;

      if (item.id !== undefined && item.id !== null) {
        id = Number(item.id);

        if (!Number.isInteger(id) || id <= 0 || ids.has(id)) {
          return res.status(400).json({
            message: "Hay un identificador de variante inválido.",
          });
        }

        ids.add(id);
      }

      normalizedVariants.push({
        ...(id !== undefined ? { id } : {}),
        size,
        color,
        stock,
      });
    }

    // Comprobamos que las variantes existentes
    // pertenezcan al producto que estamos editando.
    const existingIds = normalizedVariants
      .filter((item) => item.id !== undefined)
      .map((item) => item.id as number);

    if (existingIds.length > 0) {
      const ownedVariants = await prisma.productVariant.findMany({
        where: {
          productId,
          id: { in: existingIds },
        },

        select: {
          id: true,
          size: true,
          color: true,
        },
      });

      if (ownedVariants.length !== existingIds.length) {
        return res.status(400).json({
          message: "Una variante no pertenece a este producto.",
        });
      }

      // Conservamos la identidad de cada variante.
      for (const item of normalizedVariants) {
        if (item.id === undefined) continue;

        const original = ownedVariants.find(
          (variant) => variant.id === item.id
        );

        if (
          !original ||
          original.size !== item.size ||
          original.color !== item.color
        ) {
          return res.status(400).json({
            message:
              "No se puede cambiar la talla o el color de una variante existente.",
          });
        }
      }
    }

    // ==========================================
    // NUEVO: VALIDACIÓN DE IMÁGENES
    // ==========================================

    // Incluimos los colores existentes y los nuevos.
    // Las variantes anteriores no se eliminan en esta API.
    const allowedColors = Array.from(
      new Set([
        ...currentProduct.variants.map(
          (variant) => variant.color
        ),
        ...normalizedVariants.map(
          (variant) => variant.color
        ),
      ])
    );

    // undefined significa conservar la galería actual.
    let normalizedImages: ProductImageInput[] | undefined;

    if (images !== undefined) {
      const imageValidation = validateProductImages(
        images,
        allowedColors
      );

      if (imageValidation.ok === false) {
        return res.status(400).json({
          message: imageValidation.message,
        });
      }

      normalizedImages = imageValidation.images;
    }

    // ==========================================
    // ACTUALIZAR PRODUCTO Y VARIANTES
    // ==========================================

    const updatedProduct = await prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id: productId },

        data: {
          name: name.trim(),

          description:
            description === undefined
              ? currentProduct.description
              : description?.trim() || null,

          price: Number(price),

          // Conservamos la imagen principal.
          imageUrl:
            imageUrl === undefined
              ? currentProduct.imageUrl
              : imageUrl?.trim() || null,

          gender,
          category,
        },
      });

      // Conservamos la actualización de variantes.
      for (const item of normalizedVariants) {
        if (item.id !== undefined) {
          await tx.productVariant.update({
            where: { id: item.id },
            data: { stock: item.stock },
          });
        } else {
          await tx.productVariant.upsert({
            where: {
              productId_size_color: {
                productId,
                size: item.size,
                color: item.color,
              },
            },

            create: {
              productId,
              size: item.size,
              color: item.color,
              stock: item.stock,
            },

            update: {
              stock: item.stock,
            },
          });
        }
      }

      // Recalculamos el stock utilizando todas las
      // variantes almacenadas, no solo las recibidas.
      if (variants !== undefined) {
        const inventory = await tx.productVariant.aggregate({
          where: { productId },

          _sum: {
            stock: true,
          },
        });

        await tx.product.update({
          where: { id: productId },

          data: {
            stock: inventory._sum.stock ?? 0,
          },
        });
      }

      // ==========================================
      // NUEVO: ACTUALIZAR GALERÍA DE IMÁGENES
      // ==========================================

      if (normalizedImages !== undefined) {
        // Reemplazamos únicamente la galería de este producto.
        // No eliminamos imágenes de otros productos.
        await tx.productImage.deleteMany({
          where: { productId },
        });

        // Guardamos la nueva galería.
        if (normalizedImages.length > 0) {
          await tx.productImage.createMany({
            data: normalizedImages.map((image) => ({
              productId,
              imageUrl: image.imageUrl,
              color: image.color,
              position: image.position,
            })),
          });
        }
      }

      // Devolvemos el producto completo.
      return tx.product.findUniqueOrThrow({
        where: { id: productId },

        include: {
          variants: {
            orderBy: [
              { size: "asc" },
              { color: "asc" },
            ],
          },

          images: {
            orderBy: [
              { position: "asc" },
              { id: "asc" },
            ],
          },
        },
      });
    });

    return res.status(200).json(updatedProduct);
  } catch (error) {
    console.error(
      "Error actualizando producto e inventario:",
      error
    );

    return res.status(500).json({
      message: "No se pudieron guardar los cambios del producto.",
    });
  }
}