import Head from "next/head";
import "@/styles/globals.css";
import { Provider } from "react-redux";
import { store } from "@/config/redux/store";

export default function App({ Component, pageProps }) {
  return (
    <Provider store={store}>
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>CareerLoop</title>
      </Head>
      <Component {...pageProps} />
    </Provider>
  );
}