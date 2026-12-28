export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const badRequest = (message = 'Bad request', code = 'bad_request') => new HttpError(400, code, message);
export const unauthorized = (message = 'Not authenticated') => new HttpError(401, 'unauthorized', message);
export const forbidden = (message = 'Permission denied') => new HttpError(403, 'forbidden', message);
export const notFound = (message = 'Not found') => new HttpError(404, 'not_found', message);
export const conflict = (message: string, code = 'conflict') => new HttpError(409, code, message);
export const unprocessable = (message: string, code = 'validation_error') => new HttpError(422, code, message);
