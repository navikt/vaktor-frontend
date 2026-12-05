import type { NextPage } from 'next'
import moment from 'moment'
import 'moment/locale/nb'
import { useAuth } from '../context/AuthContext'
import DineVakter from '../components/DineVakter'
import { hasAnyRole } from '../utils/roles'

const Home: NextPage = () => {
    const { user } = useAuth()
    moment.locale('nb')

    const hasAccess = hasAnyRole(user, ['admin', 'vakthaver', 'vaktsjef'])

    if (hasAccess) {
        return (
            <div style={{ width: '100%' }}>
                <DineVakter />
            </div>
        )
    }

    return <div>Du har ikke tilgang hit!</div>
}

export default Home
