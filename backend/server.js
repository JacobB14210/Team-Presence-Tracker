require("dotenv").config();

const express = require("express");
const mysql = require("mysql2");
const cors = require("cors");
const cron = require("node-cron");
const nodemailer = require("nodemailer");
const bcrypt = require(`bcrypt`);
const jwt = require("jsonwebtoken");

const app = express();

const allowedOrigins = [
    process.env.FRONTEND_URL,
    process.env.NETWORK_FRONTEND_URL
].filter(Boolean);

app.use(cors({
    origin: function (origin, callback) {
        // Allow requests without an Origin header,
        // such as certain server-to-server or local tools.
        if (!origin || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }

        return callback(new Error("Not allowed by CORS"));
    }
}));

app.use(express.json());

const { OAuth2Client } = require("google-auth-library");

const CLIENTID = process.env.GOOGLE_CLIENT_ID;

const client = new OAuth2Client(CLIENTID);

const db = mysql.createConnection({ // Connect to the SQL Server
    host: process.env.SQL_HOST,
    user: process.env.SQL_USER,
    password: process.env.SQL_PASS,
    database: process.env.SQL_DATABASE,
});

db.connect((err) => { // Checks for connection fail
    if (err) {
        console.error("Database connection failed:");
        console.error(err);
        return;
    }

    console.log("Connected to Database");
});

// Authenticate the gmail user
const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.GOOGLE_APP_PASS
    }
});

// Schedule sendDailyEmails function every 7 am, mon - fri
cron.schedule("0 7 * * 1-5", async () => {
    const today = new Date().toLocaleDateString("en-CA");
    const timeOffResults = await getAllApproved(today); // Get all user's time off for today
    const text = buildEmailText(timeOffResults, today); // Format text of email
    const emailResults = await getAllEmails(); // Get all emails in the database to send daily email to

    await sendDailyEmail(emailResults, text);
});

/**
 * @description Uses transporter to send an email of the list of employee's in the office.
 * 
 * @param {String[]} emails - list of emails to send to.
 * @param {String} text - Text for the body of the email.
 */
async function sendDailyEmail(emails, text) {
    try {
        await transporter.sendMail({ // Send the daily email
            from: process.env.EMAIL_USER,
            to: emails,
            subject: "Team Presence Update",
            text: `${text}`
        });

        console.log("Daily email sent successfully");
    }
    catch (error) {
        console.error("Error sending daily email:", error);
    }
}

/**
 * @description Builds the text for the body of the email.
 * 
 * @param {String[]} timeOffResults - List of employees with approved time off request.
 * @param {Date} today - The day the email is sent.
 * 
 * @returns {String} - Text for the email.
 */
function buildEmailText(timeOffResults, today) {
    let text = `Approved Time Off For: ${today}\n`;

    if (timeOffResults.length === 0) {
        return "No approved time off"
    }

    timeOffResults.forEach((request, index) => {
        text += `${index + 1}. ${request.name}`;

        const startDate = new Date(request.start_date)
            .toISOString()
            .split("T")[0];

        const endDate = new Date(request.end_date)
            .toISOString()
            .split("T")[0];

        if (request.leave_early && startDate === today) {
            text += `, leaves early at ${request.leave_time.slice(0, 5)}`;
        }

        if (request.return_late && endDate === today) {
            text += `, returns late at ${request.return_time.slice(0, 5)}`;
        }

        text += "\n";
        
    });

    return text;

}

/**
 * @description Runs an SQL query to get all the emails in the database.
 * 
 * @returns {Object[]} - All emails from the databse to send the daily email to.
 */
async function getAllEmails() {
    const getAllEmailsSQL = "SELECT email FROM users";

    return new Promise((resolve, reject) => {
        db.query(getAllEmailsSQL, (err, res) => {
            if (err) {
                reject(err);

                return;
            }

            const emails = res.map(user => user.email);

            console.log("Retrieved all emails");

            resolve(emails);
        });
    });
}

/**
 * @description Helper function to get all the approved time off request.
 * 
 * @param {Date} date - Date for daily email.
 * 
 * @returns {Object[]} - All approved time off requests for the day. 
 */
async function getAllApproved(date) {
    const getAllApprovedSQL = `
        SELECT
            time_off.id,
            time_off.user_id,
            users.name,
            time_off.start_date,
            time_off.end_date,
            time_off.leave_early,
            time_off.return_late,
            time_off.leave_time,
            time_off.return_time
        FROM time_off
        JOIN users
            ON time_off.user_id = users.id
        WHERE ? BETWEEN time_off.start_date AND time_off.end_date
            AND status = 'approved'
    `;

    return new Promise((resolve, reject) => {
        db.query(getAllApprovedSQL, [date], (err, results) => {
            if (err) {
                reject(err);

                return;
            }

            console.log("Retrieved all approved time off")

            resolve(results);
        });
    });
}

/**
 * @description Checks if the user is authenticated to use the application.
 * 
 * @returns {Boolean} - If the current user is authenticated for the application.
 */
function authenticateToken(req, res, next) {
    const authHeader = req.headers["authorization"];

    const token = authHeader && authHeader.split(" ")[1];

    if (!token) { // Check if user has authentication token
        console.log("Authentication required");

        return res.status(401).json({
            success: false,
            message: "Authentication required"
        });
    }

    jwt.verify( // Create a JWT token
        token,
        process.env.JWT_SECRET,
        (err, user) => {
            if (err) {
                console.log("Error Authenticating");

                return res.status(403).json({
                    success: false,
                    message: "Invalid or expired token"
                });
            }

            console.log("Authenticated User");

            req.user = user;

            next();
        }
    )
}

/**
 * @description Checks if the user is an admin.
 * 
 * @returns {Boolean} - If the current user is an admin for the application.
 */
function requireAdmin(req, res, next) {
    if (req.user.role !== "Admin") { // Check if user has admin role
        console.log("Admin access required");

        return res.status(403).json({
            success: false,
            message: "Admin access required"
        });
    }

    console.log("Authenticated Admin")

    next();
}

/**
 * @description Checks if the user has enough hours to create a time off request.
 * 
 * @param {Number} hoursToSubtract - Hours that subtract from the user's balance.
 * @param {String} reason - The reason balance the hours will subtract from.
 * @param {Number} userID - The ID of the user to subtract hours from.
 * 
 * @returns {Boolean} - If the user has enough hours for the time off request.
 */
async function checkEnoughHours(hoursToSubtract, reason, userID) {
    // Get the balance for this specific user
    const getUserHoursSQL = `
        SELECT
            ${reason}
                AS
                    availableHours
        FROM
            users
        WHERE
            id = ?
    `;

    return new Promise((resolve, reject) => {
        db.query(getUserHoursSQL, [userID], (err, results) => {
            if (err) {
                console.error("Error getting user hours:", err);

                return reject(err);
            }

            if (results.length === 0) {
                return resolve({
                    success: false,
                    message: "User's hours not found"
                });
            }

            const availableHours = Number(results[0].availableHours);

            // Check whether the user has enough hours
            if (availableHours < hoursToSubtract) {
                return resolve({
                    success: false,
                    message: "Not enough hours available"
                });
            }

            return resolve({
                success: true,
                availableHours: availableHours
            });
        });

    });
}

/**
 * @description Gets the new hours balance for a user to update hours for a reason.
 * 
 * @param {Number} hoursToSubtract - Hours to subtract from the total hours.
 * @param {String} reason - Reason to subtract hours from.
 * @param {Number} userID - ID of the user to subtract hours from.
 * 
 * @returns {Number} - Updated value for the total hours of a user and the reason.
 */
async function getNewBalance(hoursToSubtract, reason, userID) {
    const checkResults = await checkEnoughHours(hoursToSubtract, reason, userID);

    if (!checkResults.success) {
        return {
            success: false,
            message: checkResults.message
        };
    }

    const availableHours = checkResults.availableHours;
    const newBalance = availableHours - hoursToSubtract;

    return {
        success: true,
        balance: newBalance
    };
}

/**
 * @description Subtract the hours of a reason for an employee
 * 
 * @param {Number} userID - ID of the user to subtract hours from.
 * @param {Number} newBalance - The new balance to update the hours to.
 * @param {String} reason - The reason to update the hours balance for.
 * 
 * @returns {Boolean} - If subtracting the hours was successfull. 
 */
async function subtractHours(userID, newBalance, reason) {
    const updateBalanceSQL = `
        UPDATE
            users
        SET
            ${reason} = ?
        WHERE
            id = ?
    `;

    return new Promise((resolve, reject) => {
        db.query(updateBalanceSQL, [newBalance, userID], (err, results) => {
            if (err) {
                console.error("Error updating hours:", err);
                return reject(err);
            }

            if (results.affectedRows === 0) {
                return resolve({
                    success: false,
                    message: "Could not find user to update"
                });
            }

            return resolve({
                success: true,
                message: "Successfully subtracted hours from user"
            });
        });
    });
}

/**
 * @route GET /user-balance
 * 
 * @description Retrieves the user's hours balance.
 * 
 * @returns {Object} 500 - Internal server error getting hours balance for user.
 * @returns {Object} 404 - User does not exist in the database.
 * @returns {Object} 200 - Successfully retrieves a user's balance.
 */
app.get("/user-balance", authenticateToken, (req, res) => {
    const userID = req.user.id

    const getUserHoursSQL = `
        SELECT
            sick,
            vacation,
            non_work,
            personal
        FROM
            users
        WHERE
            id =?
    `;

    db.query(getUserHoursSQL, [userID], (err, results) => {
        if (err) {
            console.error("Error getting hours for user: ", err);

            return res.status(500).json({
                success: false,
                message: "Failed to get hours for user"
            });
        }

        if (results.length === 0) {
            console.log("User not found");

            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        console.log("Retreived user's hours");

        res.status(200).json({
            success: true,
            hours: results[0]
        });
    })
});

/**
 * @route GET /all-users
 * 
 * @description Gets all employee information to display in Accounts page.
 * 
 * @middleware authenticateToken - Verifies the user's authentication token.
 * @middleware requireAdmin - Ensures the authenticated user has administrator privileges.
 * 
 * @returns {Object} 500 - Internal server error while getting all users.
 * @returns {Object} 200 - Successfully returns data of all users for display.
 */
app.get("/all-users", authenticateToken, requireAdmin, (req, res) => {
    const getAllUsersSQL = `
        SELECT
            id,
            email,
            name,
            sick,
            vacation,
            non_work,
            personal
        FROM
            users
    `;

     db.query(getAllUsersSQL, (err, results) => {
        if (err) {
            console.error("Error getting all users: ", err);

            return res.status(500).json({
                success: false,
                message: "Failed to get all users"
            });
        }

        console.log("Retrieved all users");

        res.status(200).json({
            success: true,
            users: results
        });
    })
});

/**
 * @route GET /selected-date
 * 
 * @description Retrieves all time off request information for selected date.
 * 
 * @query {Date} date - Selected date to get time off request data.
 * 
 * @returns {Object} 500 - Internal server error getting approved time off for selected date.
 * @returns {Object} 200 - Successfully retrieved all approved time off request for selected date.
 */
app.get("/selected-date", authenticateToken, (req, res) => {
    const date = req.query.date;

    const getSelectedDateSQL = `
        SELECT
            time_off.id,
            time_off.user_id,
            users.name,
            time_off.start_date,
            time_off.end_date,
            time_off.reason,
            time_off.leave_early,
            time_off.return_late,
            time_off.leave_time,
            time_off.return_time
        FROM time_off
        JOIN users
            ON time_off.user_id = users.id
        WHERE ? BETWEEN time_off.start_date AND time_off.end_date
            AND status = 'approved'
    `;

    db.query(getSelectedDateSQL, [date], (err, results) => {
        if (err) {
            console.error(`Error getting approved time off for ${date}: `, err);

            return res.status(500).json({
                success: false,
                message: `Failed to get approved time off for ${date}`
            });
        }

        console.log(`Retrieved approved time off for ${date}`);

        res.status(200).json({
            success: true,
            requests: results
        });
    })
});

/**
 * @route GET /all-approved
 * 
 * @description Retrieves all the approved time off request data for display.
 * 
 * @returns {Object} 500 - Internal server error while retrieving approved time of request data.
 * @returns {Object} 200 - Successfully retrieved all approved time off request data.
 */
app.get("/all-approved", authenticateToken, (req, res) => {
    const getAllApprovedTimeOffSQL = `
        SELECT
            time_off.id,
            time_off.user_id,
            users.name,
            time_off.start_date,
            time_off.end_date,
            time_off.reason,
            time_off.leave_early,
            time_off.return_late,
            time_off.leave_time,
            time_off.return_time,
            time_off.total_hours
        FROM time_off
        JOIN users
            ON time_off.user_id = users.id
        WHERE status = 'approved'
    `;

    db.query(getAllApprovedTimeOffSQL, (err, results) => {
        if (err) {
            console.error("Error getting all time off: ", err);

            return res.status(500).json({
                success: false,
                message: "Failed to get all approved time off"
            });
        }

        console.log("Retrieved all approved time off");

        res.status(200).json({
            success: true,
            requests: results
        });
    });
});

/**
 * @route GET /request-history
 * 
 * @description Retrieves history of time off requests for the user.
 * 
 * @returns {Object} 500 - Internal server error retrieving history of time off requests for the user.
 * @returns {Object} 200 - Successfully retrieved history of time off requests for the user.
 */
app.get("/request-history", authenticateToken, (req, res) => {
    const userID = req.user.id

    const getAllUsersTimeOff =`
        SELECT
            time_off.id,
            time_off.start_date,
            time_off.end_date,
            time_off.status,
            time_off.reason,
            time_off.leave_early,
            time_off.return_late,
            time_off.leave_time,
            time_off.return_time,
            time_off.total_hours
        FROM
            time_off
        WHERE
            user_id = ?
    `;

    db.query(getAllUsersTimeOff, [userID], (err, results) => {
        if (err) {
            console.error("Error getting time off for a user: ", err);

            return res.status(500).json({
                success: false,
                message: "Failed to get time off for a user"
            });
        }

        console.log("Retrieved all approved time off");

        res.status(200).json({
            success: true,
            requests: results
        });
    });
});

/**
 * @route GET /all-pending
 * 
 * @description Gets all the time off requests that are pending.
 * 
 * @returns {Object} 500 - Internal server error getting pending time off requests.
 * @returns {Object} 200 - Retrieved all pending time off requests.
 */
app.get("/all-pending", authenticateToken, requireAdmin, (req, res) => {
    const getAllPendingSQL = `
        SELECT
            time_off.id,
            time_off.user_id,
            users.name,
            time_off.start_date,
            time_off.end_date,
            time_off.reason,
            time_off.leave_early,
            time_off.return_late,
            time_off.leave_time,
            time_off.return_time,
            time_off.total_hours
        FROM time_off
        JOIN users
            ON time_off.user_id = users.id
        WHERE status = 'Pending'
    `;

    db.query(getAllPendingSQL, (err, results) => {
        if (err) {
            console.error("Error getting all pending time off requests: ",err);

            return res.status(500).json({
                success: false,
                message: "Failed to get all pending time off requests"
            });
        }

        console.log("Retrieved all pending time off requests")

        res.status(200).json({
            success: true,
            requests: results
        });
    });
});

/**
 * @route GET /all-past
 * 
 * @description
 */
app.get("/all-past", authenticateToken, requireAdmin, (req, res) => {
    const getAllPastSQL = `
        SELECT
            time_off.*,
            users.name
        FROM
            time_off
        JOIN
            users
                ON
                    time_off.user_id = users.id
        WHERE
            time_off.start_date >= DATE_FORMAT(
            DATE_SUB(CURDATE(), INTERVAL 1 MONTH), '%Y-%m-01')
        AND
            time_off.start_date < DATE_FORMAT(CURDATE(), '%Y-%m-01')
        AND
            time_off.status <> 'Pending'
        ORDER BY
            time_off.start_date DESC
    `;

    db.query(getAllPastSQL, (err, results) => {
        if (err) {
            console.error(err);

            return res.status(500).json({
                message: "Failed to retrieve past requests."
            });
        }

        res.status(200).json({
            requests: results
        });
    });
});

/**
 * @route PUT /update-hours
 * 
 * @description Updates and employee's available time off balance.
 * 
 * @middleware authenticateToken - Verifies the user's authentication token.
 * @middleware requireAdmin - Ensures the authenticated user has administrator privileges.
 * 
 * @query {number} userID - ID of the employee who's hours are being updated.
 * 
 * @body {number} sick - Updated sick hours.
 * @body {number} vacation - Updated vacation hours.
 * @body {number} non_work - Updated non-work hours.
 * @body {number} personal - Updated personal hours.
 * 
 * @returns {Object} 400 - Invalid employee id or hour values.
 * @returns {Object} 500 - Internal server error while updating hours.
 * @returns {Object} 200 - Successfully updated hours of a user
 */
app.put("/update-hours", authenticateToken, requireAdmin, async (req, res) => {
    const userID = Number(req.query.userID);
    const { name, sick, vacation, non_work, personal } = req.body;

    // Validate employee ID
    if (!Number.isInteger(userID) || userID <= 0) {
        console.log("Invalid employee ID");
        
        return res.status(400).json({
            success: false,
            message: "Invalid employee ID"
        });
    }

    // Validate hour values
    const hours = [sick, vacation, personal, non_work];

    const validHours = hours.every(value =>
        value !== "" &&
        value !== null &&
        value !== undefined &&
        Number.isFinite(Number(value)) &&
        Number(value) >= 0
    );

    if (!validHours) {
        console.log("Hours must be a non-negative numbers");

        return res.status(400).json({
            success: false,
            message: "Hours must be non-negative numbers"
        });
    }

    const updateHoursSQL = `
        UPDATE
            users
        SET
            sick = ?, vacation = ?, personal = ?, non_work = ?
        WHERE
            id = ?
    `;

    db.query(updateHoursSQL, [Number(sick), Number(vacation), Number(personal), Number(non_work), userID], async (err, results) => {
        if (err) {
            console.error("Error update user hours: ", err);

            return res.status(500).json({
                success: false,
                message: "Update hours error"
            });
        }

        console.log("Successfully changed hours");

        res.status(200).json({
            success: true,
            message: `Hours updated for ${name}`
        });
    });
});

/**
 * @route PUT /update-request
 * 
 * @description Updates information of an already created request.
 * 
 * @middleware authenticateToken - Verifies teh user's authentication token.
 * @middleware requireAdmin - Ensures the authenticated user has administrator privileges.
 * 
 * @body {number} requestID - The id of the request being updated.
 * @body {Date} startDate - Start date of the time off request.
 * @body {Date} endDate - End date of the time off request.
 * @body {String} reason - Reasons for the time off request.
 * @body {Boolean} leaveEarly - If employee wants to leave early.
 * @body {Boolean} returnLate - If employee wants to return late.
 * @body {Time} leaveTime - Time the emplyee will leave early.
 * @body {Time} returnLate - Time the employee will return late.
 * @body {number} usedHours - Amount of hours used for the time off request.
 * 
 * @return {Object} 500 - Internal server error while updating information of a time off request.
 * @return {Object} 200 - Successfully updated information of a time off request
 */
app.put("/update-request", authenticateToken, requireAdmin, async (req, res) => {
    const { requestID, startDate, endDate, reason, leaveEarly, returnLate, leaveTime, returnTime, usedHours } = req.body;

    const newStartDate = startDate.split("T")[0];
    const newEndDate = endDate.split("T")[0];

    const updateRequestSQL = `
        UPDATE
            time_off
        SET
           start_date = ?, end_date = ?, reason = ?, leave_early = ?, return_late = ?, leave_time = ?, return_time = ?, total_hours = ?
        WHERE
            id = ?
    `;

    db.query(updateRequestSQL, [newStartDate, newEndDate, reason, leaveEarly, returnLate, leaveTime, returnTime, usedHours, requestID], async (err, results) => {
        if (err) {
            console.error("Error updating time off request: ", err);

            return res.status(500).json({
                success: false,
                message: "Update time off request error"
            });
        }

        console.log("Updated time off request information");

        res.status(200).json({
            success: true,
            message: "Request information updated"
        });
    });
});

/**
 * @route POST /login
 * 
 * @description Checks if login credentials entered match entries in the database.
 * 
 * @body {String} email - Email input.
 * @body {String} password - Password input.
 * 
 * @returns {Object} 500 - Internal server error while logging in.
 * @returns {Object} 404 - User does not exist in the database.
 * @returns {Object} 403 - Incorrect email or password.
 * @returns {Object} 200 - Correct email and passowrd.
 */
app.post("/login", async (req, res) => {
    const { email, password } = req.body;

    const getEmailSQL = "SELECT * FROM users WHERE email = ?";

    db.query(getEmailSQL, [email], async (err, results) => {
        if (err) {
            console.error("Error loging in: ", err);

            return res.status(500).json({
                success: false,
                message: "Login error"
            });
        }

        if (results.length === 0) { // Check if user exists in database
            console.log(`User does not exist for email: ${email}`);

            return res.status(404).json({
                success: false,
                message: "Incorrect email or password"
            });
        }

        // Get only user in database
        const user = results[0];
        
        // Check if hashed passwords match
        const passwordMatch = await bcrypt.compare(password, user.pass_hash);

        // Create jwt token for user if passwords match
        if (passwordMatch) {
            const token = jwt.sign(
                {
                    id: user.id,
                    role: user.emp_type
                },
                process.env.JWT_SECRET,
                {
                    expiresIn: "1h"
                }
            );

            console.log(`Logged in and created JWT token for user ${email}`);

            return res.status(200).json({
                success: true,
                token: token,
                id: user.id,
                name: user.name,
                email: user.email,
                emp_type: user.emp_type
            });
        }

        return res.status(403).json({
            success: false,
            message: "Incorrect email or password"
        });
    });
});

/**
 * @route PUT /google-login
 * 
 * @description Checks if google login already exists in the database.
 * 
 * @body {token} - Credentials for the google login.
 * 
 * @returns {Object} 500 - Internal server error while logging in.
 * @returns {Object} 404 - User does not exist in the database.
 * @returns {Object} 200 - Google login is successfull.
 */
app.post("/google-login", async (req, res) => {
    const { token } = req.body;

    try {
        const ticket = await client.verifyIdToken({
            idToken: token,
            audience: CLIENTID,
        });

        const payload = ticket.getPayload();

        const email = payload.email;

        const getEmailSQL = "SELECT * FROM users WHERE email = ?";

        db.query(getEmailSQL, [email], (err, results) => {
            if (err) {
                console.error("Google login error: ", err);

                return res.status(500).json({
                    success: false,
                    message: "Google login error"
                });
            }

            if (results.length === 0) { // Check if user exists in database
                console.log("User does not exist for the email");
                
                return res.status(404).json({
                    success: false,
                    message: "Incorrect email or password"
                });
            }

            const user = results[0];

            const token = jwt.sign({
                id: user.id,
                role: user.emp_type
            },
            process.env.JWT_SECRET,
            {
                expiresIn: "1h"
            });

            console.log(`Logged in and created JWT token for user ${email}`);

            return res.status(200).json({
                token: token,
                success: true,
                id: user.id,
                name: user.name,
                email: user.email,
                emp_type: user.emp_type
            });
        });
    }
    catch (err) {
        console.error(err);

        return res.status(500).json({
            success: false,
            message: "Error logging in with google"
        });
    }
});

/**
 * @route POST /create-account
 * 
 * @description Creates an account using email, name, password, and emp_type.
 * 
 * @body {String} email - Email of the new user.
 * @body {String} name - Name of the new user.
 * @body {String} password - Hashed password for the new user.
 * @body {String} emp_type - Employee type of the new user
 * 
 * @returns {Object} 500 - Internal server error while creating the account.
 * @returns {Object} 409 - Email entered is already being used.
 * @returns {Object} 200 - Successfully created account.
 */
app.post("/create-account", async (req, res) => {
    const { email, name, password, emp_type } = req.body;

    const getEmailSQL = "SELECT * FROM users WHERE email = ?";

    // Check if email already exists
    db.query(getEmailSQL, [email], async (err, results) => {
        if (err) {
            console.error("Error checking for existing email");

            return res.status(500).json({
                success: false,
                message: "Error creating email"
            });
        }

        if (results.length > 0) {
            return res.status(409).json({
                success: false,
                message: "Error creating email"
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const insertUserSQL = `
            INSERT INTO users
                (email,name,pass_hash,emp_type)
            VALUES
                (?, ?, ?, ?)
        `;
        
        db.query(insertUserSQL, [email, name, hashedPassword, emp_type], (err, results) => {
            if (err) {
                console.error("Error adding new user to database");

                return res.status(500).json({
                    success: false,
                    message: "Error creating account"
                });
            }

            console.log("Created new user");

            return res.status(200).json({
                success: true,
                message: "Successfully created account"
            });
        });
    });
});

/**
 * @route POST /create-request
 * 
 * @description Creates a new time off request.
 * 
 * @body {Date} startDate - Start date of the time off request.
 * @body {Date} endDate - End date of the time off request.
 * @body {String} reason - Reasons for the time off request.
 * @body {Boolean} leaveEarly - If employee wants to leave early.
 * @body {Boolean} returnLate - If employee wants to return late.
 * @body {Time} leaveTime - Time the emplyee will leave early.
 * @body {Time} returnLate - Time the employee will return late.
 * @body {number} usedHours - Amount of hours used for the time off request.
 * 
 * @returns {Object} 500 - Internal server error while creating the request.
 * @returns {Object} 400 - Insufficient hours or invalid request data.
 * @returns {Object} 201 - Time off request successfully created.
 */
app.post("/create-request", authenticateToken, async (req, res) => {
    const userID = req.user.id;
    const { startDate, endDate, reason, leaveEarly, returnLate, leaveTime, returnTime, usedHours } = req.body;
    
    const checkResults = await checkEnoughHours(usedHours, reason, userID);

    if (!checkResults.success) {
        return res.status(400).json({
            success: false,
            message: "You don't have enough hours"
        });
    }
    
    let newBalance;

    if (reason === "Sick") {

        const newBalanceResults = await getNewBalance(usedHours, reason, userID);

        if (!newBalanceResults.success) {
            return res.status(400).json({
                success: false,
                message: newBalanceResults.message
            });
        }

        newBalance = newBalanceResults.balance;
    }

    const insertRequestSQL = `
        INSERT INTO time_off
            (status, user_id, start_date, end_date, reason, leave_early, return_late, leave_time, return_time, total_hours)
        VALUES
            (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    db.query(insertRequestSQL, [reason === "Sick" ? "Approved" : "Pending", userID, startDate, endDate, reason, leaveEarly, returnLate, leaveTime || null, returnTime || null, usedHours], async (err, results) => {
        if (err) {
            console.error("Error creating time off request:", err);

            return res.status(500).json({
                success: false,
                message: "Failed to create time off request"
            });
        }

        const newRequestID = results.insertId;

        console.log("Created a new time off request");

           // Retrieve the newly created request
        db.query("SELECT * FROM time_off WHERE id = ?", [newRequestID], async (err, requestResults) => {
            if (err) {
                console.error("Error retrieving new request:", err);

                return res.status(500).json({
                    success: false,
                    message: "Request created, but failed to retrieve it."
                });
            }

            const newRequest = requestResults[0];

            // Automatically subtract hours for Sick requests
            if (reason === "Sick") {
                const subtractResults = await subtractHours(
                    userID,
                    newBalance,
                    reason
                );

                if (!subtractResults.success) {
                    return res.status(500).json({
                        success: false,
                        message: subtractResults.message
                    });
                }
            }

            return res.status(200).json({
                success: true,
                message: "Time off request successfully created",
                request: newRequest
            });
        });
    });
});

/**
 * @route POST /approve-request
 * 
 * @description Update status of time off request and balance of hours for the user.
 * 
 * @middleware authenticateToken - Verifies the user's authentication token.
 * @middleware requireAdmin - Ensures teh authenticated user has administrator privileges.
 * 
 * @body {number} requestID - ID of the time off request.
 * 
 * @returns {Object} 500 - Error getting time off request data and changing status of time off request.
 * @returns {Object} 404 - Error finding time off request data.
 * @returns {Object} 400 - Eror processing time off request and user's balance.
 * @returns {Object} 200 - Successfully approved time off request.
 */
app.post("/approve-request", authenticateToken, requireAdmin, (req, res) => {
    const { requestID } = req.body;

    const getRequestHoursSQL = `
        SELECT
            id,
            total_hours,
            reason,
            user_id,
            status
        FROM
            time_off
        WHERE
            id = ?
    `;

    db.query(getRequestHoursSQL, [requestID], async (err, results) => {
        if (err) {
            console.error("Error getting time off request data");

            return res.status(500).json({
                success: false,
                message: "Error getting time off request data"
            });
        }

        if (results.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Time off request data does not exist"
            });
        }

        const totalHours = results[0].total_hours;
        const reason = results[0].reason;
        const employeeID = results[0].user_id;

        if (results[0].status !== "Pending") {
            return res.status(400).json({
                success: false,
                message: "This request has already been processed"
            });
        }

        try {
            const newBalanceResults = await getNewBalance(totalHours, reason, employeeID);

            if (newBalanceResults.success) {
                const subtractResults = await subtractHours(employeeID, newBalanceResults.balance, reason);

                if (subtractResults.success) { // Change status of time off request to approve
                    const updateApproveSQL = `
                        UPDATE
                            time_off
                        SET
                            status = 'Approved'
                        WHERE
                            id = ?
                    `;

                    db.query(updateApproveSQL, [requestID], (err, results) => {
                        if (err) {
                            console.error("Error approving request:", err);
                            
                            return res.status(500).json({
                                success: false,
                                message: "Error approving request"
                            })
                        }

                        if (results.affectedRows === 0) {
                            return results.status(404).json({
                                success: false,
                                message: "Could not find time off request to approve"
                            });
                        }

                        return res.status(200).json({
                            success: true,
                            message: "Successfully approved time off request"
                        });
                    });
                }
                else {
                    return res.status(500).json({
                        success: false,
                        message: subtractResults.message
                    });
                }
            }
            else {
                return res.status(400).json({
                    success: false,
                    message: newBalanceResults.message
                });
            }
        }
        catch (error) {
            console.error("Error processing approval:", error);

            return res.status(500).json({
                success: false,
                message: "An error occurred while approving the request"
            });
        }
    });
});

/**
 * @route POST /deny-request
 * 
 * @description Updates status of time off request to deny.
 * 
 * @body {number} id - id of time off request.
 * 
 * @returns {Object} 500 - Internal server error while updating status of time off request
 * @returns {Object} 200 - Successfully change status of a time off request.
 */
app.post("/deny-request", authenticateToken, requireAdmin, (req, res) => {
    const { id } = req.body;

    const updateDenySQL = `
        UPDATE
            time_off
        SET
            status = 'Denied'
        WHERE id = ?
    `;

    db.query(updateDenySQL, [id], (err, results) => {
        if (err) {
            console.error("Error changing status of request: ", err);

            return res.status(500).json({
                success: false,
                message: "Failed to change status of request"
            });
        }

        console.log("Changed staus of time off request to deny");

        res.status(200).json({
            success: true,
            message: "Changed status of time off request to deny"
        });
    })
});

/**
 * @route DELETE /delete-requests
 * 
 * @description Deletes a submitted time off request from previous months.
 * 
 * @middleware authenticateToken - Verifies the user's authentication token.
 * @middleware requireAdmin - Ensures the authenticated user has administrator privileges.
 * 
 * @body {number[]} requestIDS - List of time off request ids that are selected for deletion.
 * 
 * @returns {Obejct} 500 - Internal server error while deleting selecated time off requests.
 * @return {Object} 200 - Successfully deleted selected time off requests.
 */
app.delete("/delete-requests", authenticateToken, requireAdmin, async (req, res) => {
    const { requestIDs } = req.body;

    const placeholders = requestIDs.map(() => "?").join(", ");

    const deleteRequestsSQL = `
        DELETE FROM
            time_off
        WHERE
            id
        IN
            (${placeholders})
    `;

    db.query(deleteRequestsSQL, requestIDs, (err, results) => {
        if (err) {
            console.error("Error deleting list of requests: ", err);

            return res.status(500).json({
                success: false,
                message: "Error deleting selected requests"
            });
        }

        console.log(`Deleted ${results.affectedRows} requests`);

        res.status(200).json({
            success: true,
            message: "Successfully deleted selected requests"
        });
    });
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
});