import type { UserDoc } from '../models/User.js';
import type { IConversation } from '../models/Conversation.js';

declare global {
  namespace Express {
    interface Request {
      /** Set by requireAuth. Use authUser(req) to read it safely. */
      user?: UserDoc;
      auth?: { jti: string; exp: number };
    }
    interface Locals {
      /** Set by requireMember. */
      conversation?: IConversation;
    }
  }
}

export {};
