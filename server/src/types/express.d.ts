import type { ObjectId } from "mongodb";

export interface AuthenticatedBusinessUser {
  _id: ObjectId;
  name: string;
  email: string;
  profileImage: string;
  role: "admin" | "user" | "seller";
  sellerStatus?: "pending" | "approved" | "rejected";
  identityVerificationStatus?: "unverified" | "verified";
  isBanned: boolean;
  wishlist: ObjectId[];
  createdAt: Date;
  updatedAt: Date;
  phone?: string;
  address?: string | { city?: string; [key: string]: unknown };
  businessName?: string;
  businessDescription?: string;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedBusinessUser;
    }
  }
}

export {};
