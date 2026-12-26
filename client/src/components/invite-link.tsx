/**
 * Someone opened a friend or buddy invite without being signed in. Before
 * 2026-12-25 they saw the landing page and the invite was lost. This names who
 * invited them, and signUpThen() brings them back once their account is set up.
 */
import { useQuery } from "@tanstack/react-query";
import { useParams } from "wouter";
import { signUpThen } from "@/pages/discover";
import { Page, Kicker, Title, Btn } from "@/components/community-ui";

export function InviteSignedOut({ kind }: { kind: "buddy" | "friend" }) {
  const { token } = useParams<{ token: string }>();
  const { data, isLoading } = useQuery<{ valid: boolean; inviter: string | null }>({
    queryKey: ["/api/invites", token],
    queryFn: async () => { const r = await fetch(`/api/invites/${encodeURIComponent(token!)}`); return r.ok ? r.json() : { valid: false, inviter: null }; },
    retry: false,
  });
  if (isLoading) return null;
  if (!data?.valid) {
    return (
      <Page testId="page-invite-expired">
        <Kicker>Invite</Kicker>
        <Title sub="Invites work for a limited time. Ask for a new link.">This invite has expired</Title>
        <div><Btn onClick={() => { window.location.href = "/"; }}>See what Aithōs does</Btn></div>
      </Page>
    );
  }
  const who = data.inviter ?? "A friend";
  return (
    <Page testId="page-invite-signed-out">
      <Kicker>{kind === "buddy" ? "Battle buddies" : "Friend invite"}</Kicker>
      <Title sub={kind === "buddy" ? "You'll see when each other trains and keep a weekly score. You choose whether to show what you lifted." : "Follow each other's training and join challenges together."}>
        {who} invited you to train together
      </Title>
      <div><Btn primary onClick={() => signUpThen(window.location.pathname)} testId="button-invite-continue">Sign up or sign in to accept</Btn></div>
    </Page>
  );
}

/** A signed-out visitor on an app page, an old link or a mistyped address. All three used to show the landing page with no explanation. */
export function SignInToOpen({ path }: { path: string }) {
  return (
    <Page testId="page-sign-in-to-open">
      <Kicker>Aithōs</Kicker>
      <Title sub="If a link brought you here, it may have expired or been copied without its last few characters. Ask for a new one.">Sign in to open this page</Title>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <Btn primary onClick={() => signUpThen(path)} testId="button-sign-in-to-open">Sign in</Btn>
        <Btn onClick={() => { window.location.href = "/"; }} testId="button-open-home">See what Aithōs does</Btn>
      </div>
    </Page>
  );
}
