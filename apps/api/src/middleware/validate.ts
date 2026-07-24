import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ZodTypeAny } from "zod";

interface ValidationSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

// Valide body/query/params via Zod et remplace la valeur brute par la
// valeur parsee (types corrects, champs inconnus retires selon le schema).
// En cas d'echec, laisse le ZodError remonter a next() : c'est
// middleware/errorHandler.ts qui porte le formatage de la reponse 400,
// pour n'avoir qu'un seul endroit ou ce format est defini.
export function validate(schemas: ValidationSchemas): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (schemas.body) {
        req.body = schemas.body.parse(req.body);
      }
      if (schemas.query) {
        // req.query/req.params sont types ParsedQs/ParamsDictionary par
        // express (chaines ou tableaux de chaines) : le resultat Zod peut
        // avoir un type plus precis (ex. nombre coerce), d'ou ce cast.
        req.query = schemas.query.parse(req.query) as Request["query"];
      }
      if (schemas.params) {
        req.params = schemas.params.parse(req.params) as Request["params"];
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
