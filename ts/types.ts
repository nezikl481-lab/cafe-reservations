// Shapes of the JSON the FastAPI backend returns (app/schemas.py).
// If the backend changes a field, the TypeScript compiler shows every place that must change too.

export interface OpeningHours {
  weekday: number; // Monday = 0
  open: string; // "HH:MM"
  close: string;
}

export interface MenuItem {
  id: number;
  name: string;
  description: string;
  category: string;
  price: number;
  tags: string[];
  allergens: string[];
  image_url: string;
}

export interface MenuItemAdmin extends MenuItem {
  available: boolean;
}

export interface Slots {
  day: string; // "YYYY-MM-DD"
  guests: number;
  open: boolean;
  slots: string[]; // "HH:MM"
}

export type ReservationStatus = "confirmed" | "arrived" | "no_show" | "cancelled";

export interface Reservation {
  code: string;
  day: string;
  start: string; // "HH:MM:SS"
  end: string;
  guests: number;
  name: string;
  table: string;
  area: string;
  status: ReservationStatus;
  cancelled: boolean;
}

export interface ReservationAdmin extends Reservation {
  email: string;
  phone: string | null;
  note: string | null;
}

export interface NewReservation {
  day: string;
  start: string;
  guests: number;
  name: string;
  email: string;
  phone: string | null;
  note: string | null;
  consent: boolean;
}

export interface CafeTable {
  label: string;
  seats: number;
}

export interface DayStats {
  day: string;
  reservations: number;
  guests: number;
  occupancy: number; // 0..1
}

export interface Stats {
  days: DayStats[];
  popular_hours: Record<string, number>; // "HH:00" -> count
  no_show_rate: number;
}

/** FastAPI error body: a string for HTTPException, a list for validation errors (422). */
export interface ApiError {
  detail?: string | { loc: (string | number)[]; msg: string }[];
}
