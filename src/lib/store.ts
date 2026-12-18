import { cache } from "react";
import { prisma } from "@/lib/prisma";

const TRANSIENT_ERROR_CODES = new Set(["P1001", "P1002", "P1008", "P1017"]);

function isTransientDbError(error: unknown): boolean {
    if (!error || typeof error !== "object") return false;
    const err = error as { code?: string; name?: string; message?: string };
    if (err.code && TRANSIENT_ERROR_CODES.has(err.code)) return true;
    if (err.name === "PrismaClientInitializationError") return true;
    const msg = err.message || "";
    return (
        msg.includes("Can't reach database server") ||
        msg.includes("Connection terminated") ||
        msg.includes("ECONNRESET") ||
        msg.includes("ETIMEDOUT")
    );
}

/** Retries transient Neon cold-start or pooler connection errors before failing. */
async function withRetry<T>(fn: () => Promise<T>, retries = 2, delayMs = 800): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
        try {
            return await fn();
        } catch (error) {
            lastError = error;
            if (attempt < retries && isTransientDbError(error)) {
                await new Promise((resolve) => setTimeout(resolve, delayMs * (attempt + 1)));
                continue;
            }
            throw error;
        }
    }
    throw lastError;
}

export const getSettings = cache(async () => {
    return await withRetry(() => prisma.setting.findMany());
});

// Cars
export const getCars = cache(async () => {
    return await withRetry(() =>
        prisma.car.findMany({
            orderBy: { createdAt: 'desc' },
            include: { variants: true }
        })
    );
});

export const getCarBySlug = cache(async (slug: string) => {
    return await withRetry(() =>
        prisma.car.findUnique({
            where: { slug },
            include: { variants: true }
        })
    );
});

export async function getCarById(id: string) {
    return await withRetry(() =>
        prisma.car.findUnique({
            where: { id },
            include: { variants: true }
        })
    );
}

export async function addCar(data: any) {
    const { variants, ...carData } = data;
    return await prisma.car.create({
        data: {
            ...carData,
            variants: variants ? {
                create: JSON.parse(variants).map((v: any) => ({
                    name: v.name,
                    price: parseInt(v.price, 10) || 0,
                    specs: v.specs || "{}",
                    colors: v.colors || "[]"
                }))
            } : undefined
        }
    });
}

export async function updateCar(id: string, data: any) {
    console.log("[Store] Updating car with ID:", id);

    // Explicitly pick fields to avoid passing unknown properties to Prisma
    const allowedFields = [
        "name", "slug", "brand", "price", "status", "badge",
        "thumbnail", "gallery", "interiorGallery", "videoUrl",
        "catalogUrl", "description", "colors", "specDefinitions",
        "isActive", "isFeatured"
    ];

    const updateData: any = {};
    allowedFields.forEach(field => {
        if (data[field] !== undefined) {
            updateData[field] = data[field];
        }
    });

    if (data.variants) {
        try {
            const variantsString = typeof data.variants === 'string' ? data.variants : JSON.stringify(data.variants);
            const parsedVariants = JSON.parse(variantsString);

            if (Array.isArray(parsedVariants)) {
                updateData.variants = {
                    deleteMany: {},
                    create: parsedVariants
                        .filter((v: any) => v.name && v.name.trim() !== "") // Ensure variant has a name
                        .map((v: any) => ({
                            name: v.name,
                            price: Math.max(0, parseInt(v.price, 10) || 0),
                            specs: typeof v.specs === 'string' ? v.specs : JSON.stringify(v.specs || {}),
                            colors: typeof v.colors === 'string' ? v.colors : JSON.stringify(v.colors || [])
                        }))
                };
            }
        } catch (e) {
            console.error("[Store] Error processing variants:", e);
        }
    }

    try {
        return await prisma.car.update({
            where: { id },
            data: updateData
        });
    } catch (error: any) {
        console.error("[Store] Prisma Update Error details:", {
            code: error.code,
            meta: error.meta,
            message: error.message
        });
        throw error;
    }
}

export async function deleteCar(id: string) {
    return await prisma.car.delete({
        where: { id }
    });
}

// Testimonials
export const getTestimonials = cache(async () => {
    return await withRetry(() =>
        prisma.testimonial.findMany({
            where: { isActive: true },
            orderBy: { createdAt: 'desc' }
        })
    );
});

export async function getAllTestimonials() {
    return await withRetry(() =>
        prisma.testimonial.findMany({
            orderBy: { createdAt: 'desc' }
        })
    );
}

export async function addTestimonial(data: any) {
    return await prisma.testimonial.create({
        data
    });
}

export async function updateTestimonial(id: string, data: any) {
    return await prisma.testimonial.update({
        where: { id },
        data
    });
}

export async function deleteTestimonial(id: string) {
    return await prisma.testimonial.delete({
        where: { id }
    });
}

// Promotions
export const getPromotions = cache(async () => {
    return await withRetry(() =>
        prisma.promotion.findMany({
            where: { isActive: true },
            orderBy: { createdAt: 'desc' }
        })
    );
});

export async function getAllPromotions() {
    return await withRetry(() =>
        prisma.promotion.findMany({
            orderBy: { createdAt: 'desc' }
        })
    );
}

export async function addPromotion(data: any) {
    return await prisma.promotion.create({
        data
    });
}

export async function updatePromotion(id: string, data: any) {
    return await prisma.promotion.update({
        where: { id },
        data
    });
}

export async function deletePromotion(id: string) {
    return await prisma.promotion.delete({
        where: { id }
    });
}

// Export Types
export type { Car, CarVariant, Testimonial, Promotion, Setting, LeadLog } from "@prisma/client";
