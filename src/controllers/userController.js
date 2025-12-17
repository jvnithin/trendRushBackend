import { findUserById, updateUserById } from "../models/userModel.js";
import { AppError } from "../utils/AppError.js";

export const getProfile = async (req, res, next) => {
  try {
    const user = await findUserById(req.user.user_id);
    if (!user) throw new AppError("User not found", 404);
    res.json({
      statusCode: 200,
      statusMessage: "OK",
      data: user,
    });
  } catch (err) {
    next(err);
  }
};

export const updateProfile = async (req, res, next) => {
  try {
    const { name, lastname, email, phone, gender, avatar } = req.body;

    const result = await updateUserById(req.user.user_id, {
      name,
      lastname,
      email,
      phone,
      gender,
      avatar,
    });

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "User not found" });
    }

    const updatedUser = await findUserById(req.user.user_id);
    res.json(updatedUser);
  } catch (err) {
    console.error("Profile update error:", err);
    res.status(500).json({ message: "Failed to update profile" });
    next(err);
  }
};
