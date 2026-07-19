import { MediaType } from "@prisma/client";
import { format } from "date-fns";
import { ArrowLeft, Building2, FileText, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { hasPermission } from "@/lib/auth/permissions";
import { formatRupees } from "@/lib/format";
import { cn } from "@/lib/utils";
import { requirePermission } from "@/server/auth/context";

import { PropertyFormDialog } from "@/features/property/components/property-form-dialog";
import {
  formatArea,
  MEDIA_TYPE_LABELS,
  PROPERTY_STATUS_CLASSES,
  PROPERTY_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
} from "@/features/property/constants";
import { listProjects } from "@/features/property/server/project.service";
import { getProperty } from "@/features/property/server/property.service";

export const metadata: Metadata = {
  title: "Property",
};

export default async function PropertyDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requirePermission("property:read");
  const { id } = await params;

  const property = await getProperty(context, id);
  const canUpdate = hasPermission(context.role, "property:update");
  const projects = canUpdate ? await listProjects(context) : [];

  const images = property.media.filter(
    (item) =>
      item.type === MediaType.IMAGE || item.type === MediaType.FLOOR_PLAN,
  );
  const documents = property.media.filter(
    (item) =>
      item.type !== MediaType.IMAGE && item.type !== MediaType.FLOOR_PLAN,
  );

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-4 -ml-2">
        <Link href="/properties">
          <ArrowLeft className="size-4" aria-hidden />
          Back to properties
        </Link>
      </Button>

      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">
              {property.title}
            </h1>
            <span
              className={cn(
                "rounded-md px-2 py-1 text-xs font-medium",
                PROPERTY_STATUS_CLASSES[property.status],
              )}
            >
              {PROPERTY_STATUS_LABELS[property.status]}
            </span>
          </div>

          <p className="text-muted-foreground mt-2 text-sm">
            {[property.location, property.city]
              .filter((part) => part !== null)
              .join(", ") || "Location not set"}
            {property.projectName !== null && ` · ${property.projectName}`}
          </p>
        </div>

        {canUpdate && (
          <PropertyFormDialog
            propertyId={property.id}
            projects={projects.map((p) => ({ id: p.id, name: p.name }))}
            defaultValues={{
              title: property.title,
              projectId: property.projectId ?? "",
              builder: property.builder ?? undefined,
              type: property.type,
              status: property.status,
              price: property.price ?? undefined,
              location: property.location ?? undefined,
              city: property.city ?? undefined,
              configuration: property.configuration ?? undefined,
              areaSqft: property.areaSqft ?? undefined,
              amenities: property.amenities,
              nearbyPlaces: property.nearbyPlaces,
              description: property.description ?? undefined,
              media: property.media.map((item) => ({
                type: item.type,
                url: item.url,
                caption: item.caption ?? undefined,
              })),
            }}
            trigger={<Button variant="outline">Edit</Button>}
          />
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {images.length > 0 && (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {images.map((item) => (
                <li key={item.id}>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="focus-visible:ring-ring block overflow-hidden rounded-lg focus-visible:ring-2 focus-visible:outline-none"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.url}
                      // Caption doubles as alt text; empty when decorative.
                      alt={item.caption ?? ""}
                      className="h-32 w-full object-cover"
                      loading="lazy"
                    />
                  </a>
                </li>
              ))}
            </ul>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Details</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
              <Detail label="Price">
                {property.price === null
                  ? "On request"
                  : formatRupees(property.price)}
              </Detail>
              <Detail label="Type">
                {PROPERTY_TYPE_LABELS[property.type]}
              </Detail>
              <Detail label="Configuration">
                {property.configuration ?? "—"}
              </Detail>
              <Detail label="Area">{formatArea(property.areaSqft)}</Detail>
              <Detail label="Builder">{property.builder ?? "—"}</Detail>
              <Detail label="Possession">
                {property.possessionDate === null
                  ? "—"
                  : format(property.possessionDate, "MMM yyyy")}
              </Detail>
            </CardContent>
          </Card>

          {property.description !== null && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">About</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm whitespace-pre-wrap">
                  {property.description}
                </p>
              </CardContent>
            </Card>
          )}

          {documents.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Documents</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {documents.map((item) => (
                    <li key={item.id}>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="hover:text-foreground text-muted-foreground flex items-center gap-2 text-sm"
                      >
                        <FileText className="size-4" aria-hidden />
                        {item.caption ?? MEDIA_TYPE_LABELS[item.type]}
                        <ExternalLink className="size-3" aria-hidden />
                      </a>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          {property.amenities.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Amenities</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="text-muted-foreground space-y-1.5 text-sm">
                  {property.amenities.map((amenity) => (
                    <li key={amenity}>{amenity}</li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {property.nearbyPlaces.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Nearby</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="text-muted-foreground space-y-1.5 text-sm">
                  {property.nearbyPlaces.map((place) => (
                    <li key={place}>{place}</li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {property.media.length === 0 && (
            <Card>
              <CardContent className="flex flex-col items-center py-10 text-center">
                <Building2
                  className="text-muted-foreground/40 size-6"
                  aria-hidden
                />
                <p className="text-muted-foreground mt-3 text-xs">
                  No photos or documents yet.
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="mt-0.5 text-sm">{children}</dd>
    </div>
  );
}
