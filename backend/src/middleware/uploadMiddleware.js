import multer from "multer";
import path from "path";

const storage = multer.memoryStorage();

const createUpload = ({ allowedExtensions, maxFileSize, message }) =>
  multer({
    storage,
    fileFilter: (req, file, callback) => {
      const extension = path.extname(file.originalname || "").toLowerCase();
      if (!allowedExtensions.includes(extension)) {
        const error = new Error(message);
        error.status = 400;
        error.expose = true;
        return callback(error);
      }
      callback(null, true);
    },
    limits: { fileSize: maxFileSize },
  });

// Vercel rejects request bodies above about 4.5 MB, so CVs are capped at 4 MB.
const uploadCV = createUpload({
  allowedExtensions: [".pdf", ".doc", ".docx"],
  maxFileSize: 4 * 1024 * 1024,
  message: "Only PDF, DOC and DOCX files are allowed.",
});

export const uploadImage = createUpload({
  allowedExtensions: [".jpg", ".jpeg", ".png", ".webp"],
  maxFileSize: 3 * 1024 * 1024,
  message: "Only JPG, JPEG, PNG and WEBP profile images are allowed (maximum 3 MB).",
});

export default uploadCV;
