declare module "amphtml-validator" {
  type ValidationResult = {
    status: string;
    errors: Array<{
      line: number;
      col: number;
      message: string;
      severity: string;
    }>;
  };

  type Validator = {
    validateString(document: string, format?: string): ValidationResult;
  };

  const amphtmlValidator: {
    getInstance(): Promise<Validator>;
  };

  export default amphtmlValidator;
}
