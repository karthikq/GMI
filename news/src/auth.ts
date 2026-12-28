import NextAuth from "next-auth";
import { ObjectId } from "mongodb";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { collections, connect } from "@/lib/db";
import { sendWelcomeEmail } from "@/lib/email";
import { requestIp } from "@/lib/authRequest";
import { consumePhoneOtp, phoneIdentityKey } from "@/lib/phoneAuth";
import { phoneAuthEnabled, type PhoneAuthPurpose } from "@/lib/phoneAuthConfig";
import { verifyPassword } from "@/lib/password";
import { isEditorial } from "@/lib/roles";
import { DEFAULT_BEAT_CONFIG, DEFAULT_BEAT_DATA } from "@/lib/authorBeats";
import { createAvatarSeed, getAvatarStyle } from "@/lib/avatarSeed";

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET,
  trustHost: true,
  session: { strategy: "jwt" },
  pages: { signIn: "/signin" },
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    }),
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(credentials) {
        const email = String(credentials?.email ?? "")
          .trim()
          .toLowerCase();
        const password = String(credentials?.password ?? "");
        await connect();
        const user = await collections.users.findOne({ email });
        if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
          return null;
        }
        if (
          process.env.AUTH_EMAIL_VERIFICATION_ENABLED === "true"
          && user.emailVerificationRequired
          && !user.emailVerifiedAt
        ) {
          return null;
        }
        return {
          id: String(user._id),
          email: user.email,
          name: user.name,
          sessionVersion: Number(user.sessionVersion ?? 0),
        };
      },
    }),
    Credentials({
      id: "phone-otp",
      name: "Phone OTP",
      credentials: { challengeId: {}, otp: {}, mode: {}, username: {} },
      async authorize(credentials, request) {
        const mode = credentials?.mode === "register" ? "register" : "login";
        const purpose: PhoneAuthPurpose = mode === "register" ? "phone-registration" : "phone-login";
        if (!phoneAuthEnabled(purpose)) return null;

        const challengeId = String(credentials?.challengeId ?? "");
        const otp = String(credentials?.otp ?? "");
        const username = String(credentials?.username ?? "").trim();
        if (
          !challengeId
          || (mode === "register" && !/^[A-Za-z0-9_.]{2,20}$/.test(username))
        ) {
          return null;
        }

        let authenticatedUser: {
          id: string;
          name: string;
          email?: string;
          sessionVersion: number;
        } | null = null;
        const verified = await consumePhoneOtp(
          { challengeId, otp, purpose, ipKey: requestIp(request) },
          async ({ phone }, mongoSession) => {
            if (mode === "register") {
              const now = new Date();
              const identityKey = phoneIdentityKey(phone);
              const avatarSeed = createAvatarSeed(identityKey);
              const existingIdentity = await collections.phoneAuthIdentities.findOne(
                { _id: identityKey },
                { session: mongoSession },
              );
              const existingAccount = await collections.users.findOne(
                { phone, phoneVerifiedAt: { $type: "date" } },
                { session: mongoSession, projection: { _id: 1 } },
              );
              if (existingIdentity || existingAccount) return;

              const inserted = await collections.users.insertOne(
                {
                  phone,
                  phoneVerifiedAt: now,
                  username,
                  name: username,
                  avatarUrl: null,
                  avatarSeed,
                  avatarStyle: getAvatarStyle(avatarSeed),
                  avatarType: "generated",
                  role: "reader",
                  beat: "general",
                  secondaryBeats: [],
                  beatConfig: DEFAULT_BEAT_CONFIG,
                  beatData: DEFAULT_BEAT_DATA,
                  createdAt: now,
                  updatedAt: now,
                  sessionVersion: 0,
                },
                { session: mongoSession },
              );
              await collections.phoneAuthIdentities.insertOne(
                { _id: identityKey, userId: inserted.insertedId, createdAt: now },
                { session: mongoSession },
              );
              authenticatedUser = {
                id: String(inserted.insertedId),
                name: username,
                sessionVersion: 0,
              };
              return;
            }

            const identity = await collections.phoneAuthIdentities.findOne(
              { _id: phoneIdentityKey(phone) },
              { session: mongoSession },
            );
            let user = identity
              ? await collections.users.findOne(
                  {
                    _id: identity.userId,
                    phone,
                    phoneVerifiedAt: { $type: "date" },
                  },
                  { session: mongoSession },
                )
              : null;
            if (!identity) {
              const matches = await collections.users
                .find(
                  { phone, phoneVerifiedAt: { $type: "date" } },
                  { session: mongoSession },
                )
                .limit(2)
                .toArray();
              if (matches.length === 1) user = matches[0];
            }
            if (user && !isEditorial(user.role)) {
              if (!identity) {
                await collections.phoneAuthIdentities.updateOne(
                  { _id: phoneIdentityKey(phone) },
                  { $setOnInsert: { userId: user._id, createdAt: new Date() } },
                  { upsert: true, session: mongoSession },
                );
                const mappedIdentity = await collections.phoneAuthIdentities.findOne(
                  { _id: phoneIdentityKey(phone) },
                  { session: mongoSession },
                );
                if (!mappedIdentity?.userId.equals(user._id)) return;
              }
              authenticatedUser = {
                id: String(user._id),
                name: String(user.name ?? user.username ?? "Reader"),
                ...(typeof user.email === "string" ? { email: user.email } : {}),
                sessionVersion: Number(user.sessionVersion ?? 0),
              };
            }
          },
        );
        if (!verified || !authenticatedUser) return null;
        return authenticatedUser;
      },
    }),
  ],
  callbacks: {
    // Google sign-ins are upserted into our users collection so roles, plans
    // and profile fields live in one place. The Mongo _id becomes user.id.
    async signIn({ user, account, profile }) {
      if (account?.provider !== "google") return true;
      const googleProfile = (profile ?? {}) as Record<string, unknown>;
      const email =
        typeof googleProfile.email === "string" ? googleProfile.email.trim().toLowerCase() : "";
      if (!email || googleProfile.email_verified !== true) return false;
      try {
        await connect();
        const existingUser = await collections.users.findOne(
          { email },
          { projection: { googleId: 1, passwordHash: 1 } },
        );
        if (existingUser?.passwordHash && existingUser.googleId !== googleProfile.sub) {
          return "/signin?error=email-already-registered";
        }
        const result = await collections.users.findOneAndUpdate(
          { email, googleId: googleProfile.sub },
          {
            $set: {
              name: (googleProfile.name as string) || email.split("@")[0],
              picture: googleProfile.picture,
              googleId: googleProfile.sub,
              emailVerifiedAt: new Date(),
            },
            $setOnInsert: {
              email,
              avatarUrl: null,
              avatarSeed: createAvatarSeed(email),
              avatarStyle: getAvatarStyle(createAvatarSeed(email)),
              avatarType: "generated",
              createdAt: new Date(),
              role: "reader",
              beat: "general",
              secondaryBeats: [],
              beatConfig: DEFAULT_BEAT_CONFIG,
              beatData: DEFAULT_BEAT_DATA,
              ...(googleProfile.given_name ? { firstName: googleProfile.given_name } : {}),
              ...(googleProfile.family_name ? { lastName: googleProfile.family_name } : {}),
            },
          },
          { upsert: true, returnDocument: "after", includeResultMetadata: true },
        );
        const doc = result.value;
        if (!doc) return false;
        user.id = String(doc._id);
        const isNewAccount = result.lastErrorObject?.updatedExisting === false;
        if (isNewAccount) {
          try {
            await sendWelcomeEmail(email, doc.name);
          } catch {}
        }
        return true;
      } catch {
        return false;
      }
    },
    async jwt({ token, user }) {
      if (user?.id) {
        token.uid = user.id;
        token.sv = Number((user as unknown as { sessionVersion?: number }).sessionVersion ?? 0);
      }
      if (typeof token.uid === "string") {
        await connect();
        const doc = await collections.users.findOne(
          { _id: new ObjectId(token.uid) },
          { projection: { sessionVersion: 1 } },
        );
        if (!doc || Number(doc.sessionVersion ?? 0) !== Number(token.sv ?? 0)) {
          return null;
        }
      }
      return token;
    },
    session({ session, token }) {
      if (typeof token.uid === "string") session.user.id = token.uid;
      return session;
    },
  },
});
