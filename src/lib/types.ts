export const PURCHASING_STATUSES = ["Need", "Approved", "Ordered", "Arrived", "Covered by KOP"] as const;
export type PurchasingStatus = (typeof PURCHASING_STATUSES)[number];

export const PRICE_STATUSES = ["Verified", "Estimated"] as const;
export type PriceStatus = (typeof PRICE_STATUSES)[number];

export type Role = "student" | "captain" | "mentor";

export interface Part {
  id: string;
  section: string;
  name: string;
  description: string;
  subsystem: string;
  vendor: string;
  product_url: string;
  quantity: number;
  unit_price: number;
  price_status: PriceStatus;
  purchasing_status: PurchasingStatus;
  requested_by: string;
  approved_by: string;
  date_ordered: string | null;
  date_arrived: string | null;
  notes: string;
  /** Product photo: '' = not looked up yet, 'none' = nothing found, else its address (migration 0005). */
  image_url?: string;
  request_id?: string | null;
  created_at?: string;
  updated_at?: string;
}

/** Fields a user can set on a part (no ids/timestamps). */
export type PartInput = Omit<Part, "id" | "created_at" | "updated_at" | "request_id">;

export interface Payment {
  id: string;
  part_id: string | null;
  amount: number;
  payment_date: string;
  payment_reference: string;
  notes: string;
  created_at?: string;
}

export interface BudgetSettings {
  base_budget: number;
  student_dues: number;
  additional_funding: number;
  other_funding: number;
  funding_notes: string;
  updated_at?: string;
}

export interface Profile {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export type RequestStatus = "pending" | "approved" | "rejected";

export interface PurchaseRequest {
  id: string;
  requester_id: string;
  part_name: string;
  description: string;
  quantity: number;
  estimated_price: number;
  subsystem: string;
  preferred_vendor: string;
  product_url: string;
  justification: string;
  status: RequestStatus;
  reviewer_id: string | null;
  review_notes: string;
  created_at: string;
  reviewed_at: string | null;
}

export interface ApprovalHistory {
  id: string;
  request_id: string;
  approver_id: string | null;
  decision: "approved" | "rejected";
  notes: string;
  created_at: string;
}

export const DEFAULT_SECTIONS = ["Robot", "Outreach", "Business", "Competition"];

export const emptyPart = (section = "Robot"): PartInput => ({
  section,
  name: "",
  description: "",
  subsystem: "",
  vendor: "",
  product_url: "",
  quantity: 1,
  unit_price: 0,
  price_status: "Estimated",
  purchasing_status: "Need",
  requested_by: "",
  approved_by: "",
  date_ordered: null,
  date_arrived: null,
  notes: "",
});
