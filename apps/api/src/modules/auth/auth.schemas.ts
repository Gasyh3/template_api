import { z } from "zod";

// Regles minimales raisonnables : longueur suffisante pour resister au
// bruteforce hors-ligne, sans imposer une politique de complexite trop
// stricte (source frequente de mots de passe "compliant" mais previsibles,
// ex. Password1!). 72 caracteres = limite d'entree de bcrypt(js).
const passwordSchema = z
  .string()
  .min(8, "Le mot de passe doit contenir au moins 8 caracteres.")
  .max(72, "Le mot de passe ne doit pas depasser 72 caracteres.");

// z.string().email() est deprecie en Zod 4 au profit de z.email() : on
// normalise (trim + minuscules) puis on pipe vers le validateur de format.
const emailSchema = z.string().trim().toLowerCase().pipe(z.email("Adresse email invalide."));

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  // Pas de regle de longueur/complexite au login : on valide contre le hash
  // stocke, pas contre une politique qui a pu changer depuis l'inscription.
  password: z.string().min(1, "Le mot de passe est requis."),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1, "Le refresh token est requis."),
});

// logout prend la meme forme que refresh (le refresh token a revoquer).
export const logoutSchema = refreshSchema;

export type RegisterBody = z.infer<typeof registerSchema>;
export type LoginBody = z.infer<typeof loginSchema>;
export type RefreshBody = z.infer<typeof refreshSchema>;
