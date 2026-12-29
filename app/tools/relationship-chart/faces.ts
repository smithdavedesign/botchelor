"use client";

import { useEffect, useRef, useState } from "react";
import type { Faces } from "@/lib/relationship-chart/draw";

async function opened(url: string): Promise<HTMLImageElement | null> {
  const image = new Image();
  image.src = url;

  try {
    await image.decode();

    return image;
  } catch {
    return null;
  }
}

/** The pictures somebody picked, ready to be drawn. A new one takes the old one's place once it's open, not before. */
export function useFaces(pictures: Readonly<Record<string, string>>): Faces {
  const known = useRef<ReadonlyMap<string, HTMLImageElement>>(new Map());
  const [faces, setFaces] = useState<Faces>({});

  useEffect(() => {
    let late = false;

    const open = async () => {
      const found = await Promise.all(
        Object.entries(pictures).map(async ([id, url]) => {
          const image = known.current.get(url) ?? (await opened(url));

          return image ? [{ id, url, image }] : [];
        }),
      );

      if (late) return;

      known.current = new Map(found.flat().map(({ url, image }) => [url, image]));
      setFaces(Object.fromEntries(found.flat().map(({ id, image }) => [id, image])));
    };

    void open();

    return () => {
      late = true;
    };
  }, [pictures]);

  return faces;
}
