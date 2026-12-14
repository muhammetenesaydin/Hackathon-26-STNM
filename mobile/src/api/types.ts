// Backend ile paylaşılan veri modelleri (backend/app ve vlm_service/app/schema.py ile aynı sözleşme)
export type Severity = "low" | "medium" | "high" | "critical";

export interface Hazard {
  type: string;
  label: string;
  severity: Severity;
  direction: string;
  distance_m: number | null;
  confidence: number;
  advice: string;
}

export interface Analysis {
  summary: string;
  hazards: Hazard[];
  speech: string;
  max_severity: Severity;
  provider: string;
  model: string;
  latency_ms: number;
  frames_analyzed: number;
}

export interface Risk {
  id: string;
  type: string;
  type_tr: string;
  label: string;
  severity: Severity;
  lat: number;
  lng: number;
  status: string;
  report_count: number;
  confidence: number;
  distance_m?: number;
  last_seen: string;
}

export interface Stop {
  id: string;
  name: string;
  lat: number;
  lng: number;
  seq: number;
  dist_from_start_m: number | null;
  remaining_m?: number | null;
  direct_m?: number;
  code?: string;
  kind?: "estimated" | "estimate_off_shape" | "map_candidate";
  landmark?: string;
}

export interface LineSummary {
  id: string;
  ref: string;
  name: string;
  color: string;
  verified: boolean;
  estimated?: boolean;
  data_note: string;
  tracking_available?: boolean;
  route_image_url?: string;
  source_url?: string;
  published_stops?: string[];
  stop_source_url?: string;
  stop_count?: number;
}

export interface Line extends LineSummary {
  stops: Stop[];
  shape: [number, number][];
}

export interface Progress {
  along_m: number;
  off_route_m: number;
  on_route: boolean;
  next_stop: Stop | null;
  after_next: Stop | null;
  target: Stop | null;
  stops_until_target: number | null;
  near_estimated_target?: boolean;
  arrived: boolean;
}

export interface SosCall {
  id: string;
  status: "pending" | "in_progress" | "resolved";
  status_tr: string;
  handled_by: string | null;
  created_at: string;
}
