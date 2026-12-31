export function UseUnavailableScreen({ offerUrl }: { offerUrl: string }) {
  return (
    <div className="state-screen">
      <div className="statesheet">
        <h1>
          This use <em>can’t</em> be used.
        </h1>
        <p className="lede">
          We couldn’t reserve your use, so no issue was started and nothing was made.
        </p>
        <a className="go" href={offerUrl}>
          Back to your purchase
        </a>
      </div>
    </div>
  );
}
