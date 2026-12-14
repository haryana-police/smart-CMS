import { NextResponse } from "next/server";
import { z } from "zod";
import { apiAccess } from "@/lib/apiSecurity";
import { prisma } from "@/lib/prisma";

const DEVELOPER_USERNAMES = new Set(
  String(process.env.DEVELOPER_USERNAMES || "developer")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
);

export function isDeveloperUser(user: {
  id?: string;
  role?: string;
  username?: string;
  name?: string;
}): boolean {
  const role = (user.role || "").trim().toUpperCase();
  const username = (user.username || "").trim().toLowerCase();
  const name = (user.name || "").trim().toLowerCase();
  const id = (user.id || "").trim().toLowerCase();
  return (
    role === "DEVELOPER" ||
    DEVELOPER_USERNAMES.has(username) ||
    name === "developer admin" ||
    id.includes("developer")
  );
}

const attachmentSchema = z.object({
  name: z.string().max(255),
  type: z
    .string()
    .max(120)
    .refine(
      (t) => t.startsWith("image/") || t === "application/pdf",
      "Only image and PDF files are allowed"
    ),
  data: z.string().max(15_000_000, "Each file must be under 10 MB"),
});

const createGrievanceSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(200),
  description: z.string().trim().min(5, "Description must be at least 5 characters").max(5000),
  category: z
    .enum(["TECHNICAL", "DATA_CORRECTION", "ACCESS_ISSUE", "FEATURE_REQUEST", "OTHER"])
    .default("TECHNICAL"),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
  attachments: z.array(attachmentSchema).max(5, "Maximum 5 files allowed").optional(),
  attachmentName: z.string().max(255).optional().nullable(),
  attachmentType: z.string().max(120).optional().nullable(),
  attachmentData: z.string().max(15_000_000).optional().nullable(),
});

export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;

  try {
    const isDev = isDeveloperUser(user);

    const grievances = await prisma.grievance.findMany({
      where: isDev ? {} : { raisedById: user.id },
      include: {
        comments: {
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(
      { grievances, isDeveloper: isDev },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Failed to fetch grievances:", error);
    return NextResponse.json(
      { error: "Failed to load grievances from database." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;

  try {
    const body = await req.json();
    const parsed = createGrievanceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid grievance payload" },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const year = new Date().getFullYear();
    const rand = Math.floor(1000 + Math.random() * 9000);
    const ticketNumber = `GRV-${year}-${rand}-${Date.now().toString().slice(-4)}`;

    const created = await prisma.grievance.create({
      data: {
        ticketNumber,
        title: data.title,
        description: data.description,
        category: data.category,
        priority: data.priority,
        status: "open",
        raisedById: user.id,
        raisedByUsername: (user as any).username || user.id,
        raisedByName: user.name || (user as any).username || "Officer",
        raisedByRole: user.role || "OFFICER",
        policeStation: (user as any).stationName || null,
        district: (user as any).district || null,
        attachmentName:
          data.attachments && data.attachments.length > 0
            ? data.attachments.length === 1
              ? data.attachments[0].name
              : `${data.attachments.length} files`
            : data.attachmentName || null,
        attachmentType:
          data.attachments && data.attachments.length > 0
            ? "application/json"
            : data.attachmentType || null,
        attachmentData:
          data.attachments && data.attachments.length > 0
            ? JSON.stringify(data.attachments)
            : data.attachmentData || null,
      },
      include: {
        comments: true,
      },
    });

    return NextResponse.json({ grievance: created }, { status: 201 });
  } catch (error) {
    console.error("Failed to create grievance:", error);
    return NextResponse.json(
      { error: "Failed to create grievance" },
      { status: 500 }
    );
  }
}
