import NextAuth from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import connectDB from "@/lib/db";
import User from "@/models/User";
import { ENTITY, ENTITY_COOKIE, ENTITY_HEADER, defaultEntityFor, isMultiEntityUser, parseEntity } from "@/lib/entities";



const SESSION_REVALIDATE_MS = 5 * 60 * 1000;

// The books a request is scoped to. Resolved here — the session callback runs inside every
// getServerSession() — so every route gets session.user.activeEntity without changing how it
// reads the session. Fixed-entity users: their entity, the cookie is ignored. super-admin /
// owner: the crm_entity switcher cookie, default ALL. Same rule as lib/entityContext.js.
async function activeEntityFor(user) {
  if (!isMultiEntityUser(user)) return parseEntity(user.entity) || defaultEntityFor(user);
  try {
    const { cookies, headers } = await import("next/headers");
    return (
      parseEntity((await headers()).get(ENTITY_HEADER)) ||
      parseEntity((await cookies()).get(ENTITY_COOKIE)?.value) ||
      ENTITY.ALL
    );
  } catch {
    return ENTITY.ALL; // no request scope (scripts)
  }
}

export const authOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        try {
          await connectDB();

          if (!credentials?.email || !credentials?.password) {
            throw new Error("Email and password are required");
          }

          const user = await User.findOne({
            email: credentials.email
          }).select('+password +sessionVersion');

          if (!user) {
            throw new Error("Invalid email or password");
          }

          const isValid = await user.correctPassword(
            credentials.password,
            user.password
          );

          if (!isValid) {
            throw new Error("Invalid email or password");
          }

          user.lastLogin = new Date();
          await user.save();

          return {
            id: user._id.toString(),
            email: user.email,
            name: user.name,
            role: user.role,
            branch: user.branch || 'All',
            entity: user.entity || defaultEntityFor(user),
            sessionVersion: user.sessionVersion || 0,
          };
        } catch (error) {
          console.error("Authorization error:", error);
          throw new Error(error.message || "Authentication failed");
        }
      },
    }),
  ],

  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.branch = user.branch;
        token.entity = user.entity;
        token.sessionVersion = user.sessionVersion || 0;
        token.lastValidated = Date.now();
      }

      const dueForRevalidation =
        trigger === "update" ||
        !token.lastValidated ||
        Date.now() - token.lastValidated >= SESSION_REVALIDATE_MS;

      if (token.id && dueForRevalidation) {
        try {
          await connectDB();

          const currentUser = await User.findById(token.id).select('+sessionVersion');

          if (!currentUser) {
            return null;
          }

          const currentSessionVersion = currentUser.sessionVersion || 0;
          const tokenSessionVersion = token.sessionVersion || 0;

          if (currentSessionVersion !== tokenSessionVersion) {
            console.log(`Session invalidated for user ${token.id}: version mismatch`);
            return null;
          }

          // Role / branch / entity always come from the DB, so an admin's change to a user
          // takes effect within SESSION_REVALIDATE_MS without a re-login.
          token.name = currentUser.name;
          token.email = currentUser.email;
          token.role = currentUser.role;
          token.branch = currentUser.branch || "All";
          token.entity = currentUser.entity || defaultEntityFor(currentUser);
          token.lastValidated = Date.now();
        } catch (error) {
          console.error("Session validation error:", error);
          return null;
        }
      }

      // useSession().update() is callable from the browser, so its payload is never
      // trusted: trigger === "update" only forces the DB re-read above.

      return token;
    },

    async session({ session, token }) {
      if (token && session.user) {
        session.user.id = token.id;
        session.user.role = token.role;
        session.user.branch = token.branch;
        session.user.entity = token.entity || defaultEntityFor(token);
        session.user.activeEntity = await activeEntityFor(session.user);
      }
      return session;
    },

    async redirect({ url, baseUrl }) {
      if (url.startsWith("/")) return `${baseUrl}${url}`;
      else if (new URL(url).origin === baseUrl) return url;
      return baseUrl;
    },
  },

  pages: {
    signIn: "/login",
    error: "/login",
  },

  session: {
    strategy: "jwt",
    maxAge: 9 * 60 * 60,
    updateAge: 60 * 60,
  },

  jwt: {
    maxAge: 9 * 60 * 60,
  },

  secret: process.env.NEXTAUTH_SECRET,

  debug: process.env.NODE_ENV === "development",
};

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };