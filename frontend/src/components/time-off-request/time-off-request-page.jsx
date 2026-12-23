import { useState, useEffect } from "react";
import { Dashboard } from "../component-index";

import "./time-off-request-page.css"

export function Time() {
    const currentUser = JSON.parse(localStorage.getItem("currentUser"));
    
    const [startDate, setStart] = useState("");
    const [endDate, setEnd] = useState("");
    const [reason, setReason] = useState("");

    const [leaveEarly, setLeaveEarly] = useState(false);
    const [returnLate, setReturnLate] = useState(false);
    const [leaveTime, setLeaveTime] = useState("");
    const [returnTime, setReturnTime] = useState("");
    const [usedHours, setUsedHours] = useState("");

    const [sickHours, setSickHours] = useState(0);
    const [vacationHours, setVacationHours] = useState(0);
    const [nonWorkHours, setNonWorkHours] = useState(0);
    const [personalHours, setPersonalHours] = useState(0);

    const [history, setHistory] = useState([]);

    const [message, setMessage] = useState("");

    useEffect(() => {
        const handleHoursBalance = async () => {
            try {
                const response = await fetch(`${import.meta.env.VITE_API_URL}/user-balance`, { // Get hours for a user
                    method: "GET",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${currentUser.token}`
                    }
                });

                const data = await response.json();

                if (!response.status === 200) {
                    setMessage(data.message);
                }

                setSickHours(data.hours.sick ?? 0);
                setVacationHours(data.hours.vacation ?? 0);
                setNonWorkHours(data.hours.non_work ?? 0);
                setPersonalHours(data.hours.personal ?? 0);
            }
            catch (error) {
                setMessage("Error getting total hours balance for user: ", error);

                setSickHours(0);
                setVacationHours(0);
                setNonWorkHours(0);
                setPersonalHours(0);
            }
        };

        const handleRequestHistory = async () => {
            try {
                const response = await fetch(`${import.meta.env.VITE_API_URL}/request-history`, { // Get request history for the user
                    method: "GET",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${currentUser.token}`
                    }
                });

                const data = await response.json();

                if (response.status === 200) {
                    setHistory(data.requests);
                }
                else {
                    setHistory([]);
                }
            }
            catch (error) {
                console.error("Error getting request history:", error);

                setHistory([]);
            }
            
        }

        handleRequestHistory();
        handleHoursBalance();
    }, []);

    const handleRequestOff = async (e) => {
        e.preventDefault();

        console.log(startDate);
        console.log(endDate);

        if (startDate == "" || endDate == "") {
            setMessage("Select a start date and end date");
            return;
        }

        if (reason == "") {
            setMessage("Select a reason for time off request");
            return;
        }

        if (leaveEarly == true) {
            if (leaveTime == "") {
                setMessage("Select the time you want to leave early");
                return;
            }
        }

        if (returnLate == true) {
            if (returnTime == "") {
                setMessage("Select the time you want to return late");
                return;
            }
        }

        const response = await fetch(`${import.meta.env.VITE_API_URL}/create-request`, { // Create a time off reqeust
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${currentUser.token}`
                },
                body: JSON.stringify({
                    startDate,
                    endDate,
                    reason,
                    leaveEarly,
                    returnLate,
                    leaveTime,
                    returnTime,
                    usedHours
                })
        });

        const data = await response.json();

        if (response.status === 200) {
            setStart("");
            setEnd("");
            setReason("");

            setLeaveEarly(false);
            setReturnLate(false);
            setLeaveTime("");
            setReturnTime("");
            setUsedHours(0);

            setHistory((currentHistory) => [
                ...currentHistory,{ ...data.request}]);
        }

        setMessage(data.message);
    };

    return (
        <div>
            <Dashboard />
            <div className="time-off-request-container">
                <h1>Time Off Request</h1>
                <form onSubmit={handleRequestOff} className="time-off-request-form">
                    <div className="date-container">
                        <div className="center">
                            <label>Start Date</label>
                            <input
                                type="date"
                                value={startDate}
                                onChange={(e) => setStart(e.target.value)}/>
                        </div>
                        
                        <div className="center">
                            <input
                                type="checkbox"
                                checked={leaveEarly}
                                onChange={(e) => setLeaveEarly(e.target.checked)}/>
                            <label>Leave early</label>
                            {leaveEarly && (
                                <input
                                    type="time"
                                    value={leaveTime}
                                    onChange={(e) => setLeaveTime(e.target.value)}/>
                            )}
                        </div>
                        
                    </div>
                    
                    <div className="date-container">
                        <div className="center">
                            <label>End Date</label>
                            <input
                                type="date"
                                value={endDate}
                                onChange={(e) => setEnd(e.target.value)}/>
                        </div>
                        
                        <div className="center">
                            <input
                                type="checkbox"
                                checked={returnLate}
                                onChange={(e) => setReturnLate(e.target.checked)}/>
                            <label>Return late</label>
                            {returnLate && (
                                <input
                                    type="time"
                                    value={returnTime}
                                    onChange={(e) => setReturnTime(e.target.value)}/>
                            )}
                        </div>
                    </div>

                    <div className="center">
                        <label>Select a reason</label>
                        <select
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}>
                            <option value="" disabled>Select an option</option>
                            <option value="Sick">Sick</option>
                            <option value="Vacation">Vacation</option>
                            <option value="Non_work">Non-work</option>
                            <option value="Personal">Personal</option>
                        </select>
                    </div>

                    <div className="center">
                        <label>Total Hours</label>
                        <input
                            className="input-total-hours"
                            type="number"
                            placeholder="Hours"
                            value={usedHours}
                            onChange={(e) =>
                                setUsedHours(e.target.value)}/>
                    </div>
                    
                    <button type="submit" className="submit-button">
                        Submit Time Off Request
                    </button>
                </form>

                <p>{message}</p>

                <div className="hours-information-container">
                    <h1>Hours Balance</h1>
                    <div className="hours-balance-container">
                        <div className="hour">
                            Sick:{" " + sickHours} hour(s)
                        </div>
                        <div className="hour">
                            Vacation:{" " + vacationHours} hour(s)
                        </div>
                        <div className="hour">
                            Non-Work:{" " + nonWorkHours} hour(s)
                        </div>
                        <div className="hour">
                            Personal:{" " + personalHours} hour(s)
                        </div>
                    </div>

                    <h1>Time Off Request History</h1>
                    <div className="request-history-container">
                        <table>
                            <thead>
                                <tr>
                                    <th>Reason</th>
                                    <th>From</th>
                                    <th>To</th>
                                    <th>Status</th>
                                    <th>Total Hours</th>
                                </tr>
                            </thead>
                            <tbody>
                                {history.map((request) => (
                                    <tr key={request.id} className="request">
                                        <td>{request.reason == "Non_work" ? "Non-work" : request.reason}</td>
                                        <td>
                                            {new Date(request.start_date).toISOString().split("T")[0]}{" "}
                                            {request.leave_early ? `${request.leave_time.slice(0, 5)}` : ""}{" "}
                                        </td>
                                        <td>
                                            {new Date(request.end_date).toISOString().split("T")[0]}{" "}
                                            {request.return_late ? `${request.return_time.slice(0, 5)}` : ""}{" "}
                                        </td>
                                        <td>
                                            {request.status}
                                        </td>
                                        <td>
                                            {request.total_hours}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    );
}