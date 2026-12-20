import React, { createContext, useContext } from 'react';

interface AdContextValue {
  adsEnabled: boolean;
  showInterstitialVideo: (onComplete: () => void) => void;
}

const AdContext = createContext<AdContextValue>({
  adsEnabled: false,
  showInterstitialVideo: (cb) => cb(),
});

export function AdProvider({ children }: { children: React.ReactNode }) {
  const showInterstitialVideo = (onComplete: () => void) => {
    onComplete();
  };

  return (
    <AdContext.Provider value={{ adsEnabled: false, showInterstitialVideo }}>
      {children}
    </AdContext.Provider>
  );
}

export function useAds(): AdContextValue {
  return useContext(AdContext);
}
