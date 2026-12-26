/** Password rules, shared by the sign-up and reset screens and the server. */

// The passwords attackers try first, among those long enough to pass the length rule.
const COMMON = new Set(`password passw0rd password1 password12 password123 password1234 password! p@ssword p@ssw0rd p@ssword1 passwort
12345678 123456789 1234567890 12345678910 123123123 12341234 87654321 987654321 11111111 00000000 88888888 123321123 147258369 789456123
qwertyui qwertyuiop qwerty12 qwerty123 qwerty1234 qwerty12345 1q2w3e4r 1q2w3e4r5t 1qaz2wsx zaq12wsx qazwsxedc asdfghjk asdfghjkl asdf1234 zxcvbnm1 q1w2e3r4
iloveyou iloveyou1 sunshine sunshine1 princess princess1 football football1 baseball baseball1 basketball superman superman1 batman123 pokemon1 starwars
trustno1 whatever welcome1 welcome123 letmein1 letmein123 changeme changeme1 admin123 admin1234 administrator abcd1234 abc12345 abc123456 abcdefgh a1b2c3d4
computer internet michelle jennifer jessica1 charlie1 michael1 jordan23 liverpool chelsea1 dragon123 monkey123 master123 shadow123 killer123 freedom1 fitness1
workout1 strength gym12345 testtest test1234 access14 mustang1 corvette samsung1 google123 facebook1 lovelove hello123 hellohello secret123`.split(/\s+/));

/** Why this password can't be used, or null when it's fine. */
export function passwordProblem(password: string, email?: string | null): string | null {
  if (password.length < 8) return "Use at least 8 characters.";
  if (password.length > 200) return "Use 200 characters or fewer.";
  const p = password.toLowerCase();
  const tooEasy = COMMON.has(p) || new Set(p).size < 4 || (!!email && (p === email.toLowerCase() || p === email.toLowerCase().split("@")[0]));
  return tooEasy ? "That password is one of the first people guess. Try a few unrelated words." : null;
}
