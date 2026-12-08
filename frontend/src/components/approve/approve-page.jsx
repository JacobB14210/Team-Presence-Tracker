import { useState, useEffect } from "react";
import { Dashboard } from "../component-index";

import "./approve-page.css"

export function Approve() {
    const currentUser = JSON.parse(localStorage.getItem("currentUser"));
    const [pendings, setPendings] = useState([]);
    const [message, setMessage] = useState("");

    const [editingRequestID, setEditingRequestID] = useState(null);
    const [editedRequest, setEditedRequest] = useState({});

    // Run when browser runs
    useEffect(() => {
        const getAllPendingRequests = async () => {
            try {
                const response = await fetch(`${import.meta.env.VITE_API_URL}/pending`, { // Get all pending time off requests
                    headers: {
                        Authorization: `Bearer ${currentUser.token}`
                    }
                });

                const data = await response.json();

                if (response.status === 200) {
                    setPendings(data.requests);
                }
                else {
                    setPendings([]);
                }
            }
            catch (error) {
                console.error("Error getting all pending time off requests: ", error);

                setPendings([]);
            }
        };

        getAllPendingRequests();
    }, []);

    // Approve a time off request
    const approveRequest = async (requestId) => {
        try {
            const response = await fetch(`${import.meta.env.VITE_API_URL}/approve-request`, { // Approve time off request
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${currentUser.token}`
                    },
                    body: JSON.stringify({
                        requestID: requestId
                    })
                }
            );

            const data = await response.json();

            if (response.status === 200) {
                // Remove the approved request from the pending list
                setPendings((currentPendings) =>
                    currentPendings.filter((pending) => pending.id !== requestId));

                setMessage(data.message);
            }
            else {
                setMessage("Failed to approve request: " + data.message);
            }
        }
        catch (error) {
            setMessage("Error approving request: " + error);
        }
    };

    // Deny a time off request
    const denyRequest = async (requestId) => {
        try {
            const response = await fetch(`${import.meta.env.VITE_API_URL}/deny-request`, { // Deny time off request
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${currentUser.token}`
                    },
                    body: JSON.stringify({
                        id: requestId
                    })
                }
            );

            const data = await response.json();

            if (response.status === 200) {
                // Remove the approved request from the pending list
                setPendings((currentPendings) =>
                    currentPendings.filter(
                        (pending) => pending.id !== requestId
                    )
                );
            }
            else {
                console.error("Failed to deny request:", data.message);
            }
        }
        catch (error) {
            console.error("Error denying request:", error);
        }
    };

    // Enable editing for a specific request
    const editRequest = (pending) => {
        setEditingRequestID(pending.id);

        // Copy the original request data into editable state
        setEditedRequest({...pending});
    };

    // Update an individual field
    const handleEditChange = (field, value) => {
        setEditedRequest((currentRequest) => ({...currentRequest, [field]: value}));
    };

    const saveEdit = async () => {
        // TODO: Create an endpoint to save edit changes
    }

    // Cancel editing
    const cancelEdit = () => {
        setEditingRequestID(null);
        setEditedRequest({});
    };

    return (
        <div className="approve-container">
            <Dashboard />
            <h1>Approve</h1>
            <div className="pending-requests-container">
                <h2>Pending Time Off Requests</h2>
                <p>{message}</p>
                <div className="requests-list">
                    {pendings.length === 0 ? (
                        <p>
                            No Pending Time Off Requests
                        </p>
                    ) : (
                        pendings.map((pending, index) => (
                            <div className="pending-request" key={pending.id}>
                                {editingRequestID === pending.id ? (
                                    <div className="pending-request-info-edit">
                                        <strong>
                                            {index + 1}. {pending.name}:
                                        </strong>{" "}
                                        <select
                                            value={editedRequest.reason}
                                            onChange={(e) => handleEditChange(e.target.value)}>
                                            <option value="Sick">Sick</option>
                                            <option value="Vacation">Vacation</option>
                                            <option value="Non_work">Non-Work</option>
                                            <option value="Personal">Personal</option>
                                        </select>

                                        <div className="leave-return-container-edit">
                                            <input
                                                type="checkbox"
                                                checked={Boolean(editedRequest.leave_early)}
                                                onChange={(e) => handleEditChange("leave_early", e.target.checked)}/>
                                            <label>Leave early</label>
                                            <input
                                                type="checkbox"
                                                checked={Boolean(editedRequest.return_late)}
                                                onChange={(e) => handleEditChange("return_late", e.target.checked)}/>
                                            <label>Return Late</label>
                                        </div>

                                        <ul>
                                            <li>
                                                {"From: "}
                                                <input
                                                    type="date"
                                                    value={editedRequest.start_date?.slice(0, 10) || ""}
                                                    onChange={(e) => handleEditChange("start_date", e.target.value)}/>

                                                {editedRequest.leave_early ? (
                                                    <>
                                                    {" at "}
                                                        <input
                                                            type="time"
                                                            value={editedRequest.leave_time}
                                                            onChange={(e) => handleEditChange("leave_time", e.target.value)}/>
                                                    </>
                                                        
                                                ) : ""}
                                            </li>
                                            <li>
                                                {"To: "}
                                                <input
                                                    type="date"
                                                    value={editedRequest.end_date?.slice(0, 10) || ""}
                                                    onChange={(e) => handleEditChange("end_date", e.target.value)}/>

                                                {editedRequest.return_late ? (
                                                    <>
                                                    {" at "}
                                                        <input
                                                            type="time"
                                                            value={editedRequest.return_late}
                                                            onChange={(e) => handleEditChange("return_time", e.target.value)}/>
                                                    </>
                                                ) : ""}
                                            </li>
                                        </ul>
                                    </div>
                                ) : (
                                    <div className="pending-request-info">
                                        <strong>
                                            {index + 1}. {pending.name}:
                                        </strong>{" "}
                                        {pending.reason === "Non_work" ? "Non-work" : pending.reason}
                                        <ul>
                                            <li>
                                                {"From: "}{new Date(pending.start_date).toISOString().split("T")[0]}
                                                {pending.leave_early ? ` at ${pending.leave_time.slice(0, 5)}` : ""}
                                            </li>
                                            <li>
                                                {"To: "}{new Date(pending.end_date).toISOString().split("T")[0]}
                                                {pending.return_late ? ` at ${pending.return_time.slice(0, 5)}` : ""}
                                            </li>
                                            <li>
                                                {`Total Hours: ${pending.total_hours}`}
                                            </li>
                                        </ul>
                                    </div>
                                )}
                                
                                
                                <div className="approval-buttons">
                                    {editingRequestID === pending.id ? (
                                        <>
                                            <button className="save-button" onClick={() => saveEdit()}>
                                                Save
                                            </button>
                                            <button className="cancel-button" onClick={() => cancelEdit()}>
                                                Cancel
                                            </button>
                                        </>
                                        
                                    ) : (
                                        <>
                                            <button className="approve-button" onClick={() => approveRequest(pending.id)}>
                                                Approve
                                            </button>
                                            <button className="deny-button" onClick={() => denyRequest(pending.id)}>
                                                Deny
                                            </button>
                                            <button className="edit-button" onClick={() => editRequest(pending)}>
                                                Edit
                                            </button>
                                        </>
                                    )}
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>
        </div>
    );
}