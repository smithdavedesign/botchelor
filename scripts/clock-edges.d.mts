/** The clocks the weekly clock-ahead run uses (scripts/clock-edges.mjs). */
export type Clock = { name: string; days: number; at?: undefined } | { name: string; at: string; days?: undefined };
export declare function clockEdges(now?: Date): Clock[];
