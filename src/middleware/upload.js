import multer from 'multer';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_INVOICE_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
];

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: 4,
    fileSize: 4 * 1024 * 1024,
  },
  fileFilter: (req, file, cb) => {
    if (ALLOWED_IMAGE_TYPES.includes(file.mimetype)) {
      return cb(null, true);
    }
    const err = new Error('INVALID_FILE_TYPE');
    err.status = 400;
    return cb(err, false);
  },
});

export const uploadInvoice = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: 1,
    fileSize: 10 * 1024 * 1024,
  },
  fileFilter: (req, file, cb) => {
    if (ALLOWED_INVOICE_TYPES.includes(file.mimetype)) {
      return cb(null, true);
    }
    const err = new Error('INVALID_INVOICE_TYPE');
    err.status = 400;
    return cb(err, false);
  },
});

export const uploadInvoiceWithQr = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: 2,
    fileSize: 10 * 1024 * 1024,
  },
  fileFilter: (req, file, cb) => {
    if (file.fieldname === 'qrFile') {
      if (ALLOWED_IMAGE_TYPES.includes(file.mimetype)) {
        return cb(null, true);
      }
      const err = new Error('INVALID_FILE_TYPE');
      err.status = 400;
      return cb(err, false);
    }
    if (ALLOWED_INVOICE_TYPES.includes(file.mimetype)) {
      return cb(null, true);
    }
    const err = new Error('INVALID_INVOICE_TYPE');
    err.status = 400;
    return cb(err, false);
  },
});
