import CryptoJS from "crypto-js";

const SECRET_KEY =
  "chatapp-secret-key";

export const encryptMessage =
  (text) => {

    return CryptoJS.AES.encrypt(
      text,
      SECRET_KEY
    ).toString();

};

export const decryptMessage =
  (cipherText) => {

    if (!cipherText) return "";
    try {
      const bytes =
        CryptoJS.AES.decrypt(
          cipherText,
          SECRET_KEY
        );

      const decrypted = bytes.toString(
        CryptoJS.enc.Utf8
      );
      return decrypted || cipherText;
    } catch (error) {
      console.error("Decryption failed:", error);
      return cipherText;
    }

};