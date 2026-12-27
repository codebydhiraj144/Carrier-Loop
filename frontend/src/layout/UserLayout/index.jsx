import React, { useEffect } from "react";
import { useDispatch } from "react-redux";
import NavBarComponent from "@/Components/Navbar";
import { setTokenIsNotThere } from "@/config/redux/reducer/AuthReducer";

function UserLayout({ children }) {
  const dispatch = useDispatch();

  useEffect(() => {
    const handleUnauthorized = () => {
      dispatch(setTokenIsNotThere());
    };

    window.addEventListener("auth:unauthorized", handleUnauthorized);
    return () =>
      window.removeEventListener("auth:unauthorized", handleUnauthorized);
  }, [dispatch]);

  return (
    <div>
      <NavBarComponent />
      <main>{children}</main>
    </div>
  );
}

export default UserLayout;