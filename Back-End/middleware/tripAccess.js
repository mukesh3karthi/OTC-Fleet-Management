const jwt = require("jsonwebtoken");


module.exports = async function tripAccess(req, res, next) {
  // Set only by the authenticated employee adapter after endpoint and ownership checks.
  if (req.employeeIdentity && req.employeeOrderAccessVerified === true) return next();
  const secret = process.env.JWT_SECRET;

  // Check JWT configuration
  if (!secret) {
    return res.status(500).json({
      success: false,
      message: "Authentication is not configured.",
    });
  }

  // Read Bearer token
  const authorization = req.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(\S+)$/i);

  if (!match) {
    return res.status(401).json({
      success: false,
      message: "Please login to continue.",
    });
  }

  let payload;

  // Verify JWT token
  try {
    payload = jwt.verify(match[1], secret, {
      algorithms: ["HS256"],
    });

    if (
      !payload ||
      typeof payload !== "object" ||
      !Number.isFinite(payload.exp)
    ) {
      throw new Error("Invalid token");
    }
  } catch {
    return res.status(401).json({
      success: false,
      message: "Session expired or invalid. Please login again.",
    });
  }

  try {
    // =====================================================
    // 1. KEY ACCOUNT ACCESS
    // =====================================================

    // =====================================================
    // 2. ADMINISTRATOR ACCESS
    // =====================================================

    const configuredAdmin = process.env.ADMIN_USERNAME;

    const isAdmin =
      Boolean(configuredAdmin) &&
      payload.username === configuredAdmin &&
      (payload.role === "admin" || !payload.role) &&
      !payload.aud &&
      !payload.iss;

    if (isAdmin) {
      req.user = {
        username: payload.username,
        role: "admin",
      };

      // Administrator can view all orders
      req.tripAccessFilter = {};

      // Preserve existing business rule:
      // Orders must be created by an individual KAM.
      const isCreatingOrder =
        req.method === "POST" && (req.path === "/" || req.path === "/crane");

      if (isCreatingOrder) {
        return res.status(403).json({
          success: false,
          message: "Login as an individual Key Account to create orders.",
        });
      }

      return next();
    }

    // =====================================================
    // 3. UNAUTHORIZED ACCESS
    // =====================================================

    return res.status(403).json({
      success: false,
      message: "This login cannot access trip orders.",
    });
  } catch (error) {
    console.error("Trip access error:", error);
    return next(error);
  }
};
